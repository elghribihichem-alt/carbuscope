import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { MailMode } from './report-programming'

export function reportMailMode(): MailMode | null {
  if(process.env.REPORT_EMAIL_MODE==='capture')return (process.env.REPORT_WORKER_SECRET?.length??0)>=32?'capture':null
  if(process.env.REPORT_EMAIL_MODE!=='resend')return null
  if(!process.env.REPORT_EMAIL_API_KEY||!process.env.REPORT_EMAIL_FROM||(process.env.REPORT_WORKER_SECRET?.length??0)<32||(process.env.REPORT_LINK_SECRET?.length??0)<32)return null
  try { return new URL(process.env.REPORT_EMAIL_PUBLIC_URL??'').protocol==='https:'?'live':null } catch { return null }
}

export function validReportWorkerSecret(value: string | null) {
  const secret=process.env.REPORT_WORKER_SECRET
  if(!value||!secret||secret.length<32)return false
  const expected=Buffer.from(secret), actual=Buffer.from(value)
  return expected.length===actual.length&&timingSafeEqual(expected,actual)
}

const capability=z.object({tenant:z.string().max(150),run:z.string().uuid(),recipient:z.string().regex(/^[a-f0-9]{40}$/),expires:z.number().int()}).strict()
type Capability=z.infer<typeof capability>
const hmac=(data:string,key:string)=>createHmac('sha256',key).update(data).digest('base64url')

export function reportLink(payload:Capability) {
  const secret=process.env.REPORT_LINK_SECRET
  if(!secret||secret.length<32)throw Error('Clé de partage des rapports indisponible.')
  const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url')
  return `${encoded}.${hmac(encoded,secret)}`
}

export function readReportLink(token:string):Capability|null {
  const secret=process.env.REPORT_LINK_SECRET
  if(!secret||secret.length<32||token.length>1500)return null
  const [encoded,signature,extra]=token.split('.')
  if(!encoded||!signature||extra!==undefined)return null
  const expected=Buffer.from(hmac(encoded,secret)), actual=Buffer.from(signature)
  if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return null
  try {
    const parsed=capability.safeParse(JSON.parse(Buffer.from(encoded,'base64url').toString('utf8')))
    return parsed.success&&parsed.data.expires>Date.now()?parsed.data:null
  } catch { return null }
}

export async function sendReportMail(email:string,subject:string,text:string,key:string) {
  if(reportMailMode()!=='live')throw Error('L’envoi réel n’est pas activé.')
  const result=await fetch('https://api.resend.com/emails',{
    method:'POST',headers:{Authorization:`Bearer ${process.env.REPORT_EMAIL_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify({from:process.env.REPORT_EMAIL_FROM,to:[email],subject,text}),signal:AbortSignal.timeout(12000),redirect:'error',
  })
  const response=await result.json().catch(()=>null) as {id?:string}|null
  if(!result.ok||!response?.id)throw Error(`Service e-mail · HTTP ${result.status}`)
  return response.id
}
