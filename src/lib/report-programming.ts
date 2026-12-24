import { z } from 'zod'
import { reportDefinition, type ReportDefinition } from './report-center'

export const REPORT_TZ = 'Africa/Tunis'
export const REPORT_PLAN_KIND = 'REPORT_PLAN_V2'
export const REPORT_RUN_KIND = 'REPORT_DELIVERY_V1'
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: REPORT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: REPORT_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const reportRecipient = z.discriminatedUnion('kind',[
  z.object({kind:z.literal('member'),value:z.string().min(1).max(150)}).strict(),
  z.object({kind:z.literal('external'),value:z.string().trim().max(254).email().transform(value=>value.toLowerCase())}).strict(),
])
export const reportTiming = z.object({ frequency:z.enum(['WEEKLY','MONTHLY']), day:z.number().int().min(1).max(31), time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/) })
  .refine(value=>value.frequency==='MONTHLY'||value.day<=7,{message:'Choisissez un jour de semaine valide.'})
export const reportPlanInput = z.object({name:z.string().trim().min(3).max(120),definition:reportDefinition,timing:reportTiming,recipients:z.array(reportRecipient).min(1).max(50)}).strict()
  .refine(value=>new Set(value.recipients.map(recipient=>recipient.kind+':'+recipient.value)).size===value.recipients.length,{message:'Chaque destinataire doit apparaître une seule fois.'})

export type ProgramInput = z.infer<typeof reportPlanInput>
export type Recipient = ProgramInput['recipients'][number]
export type MailMode = 'capture' | 'live'
export type Program = ProgramInput & {id:string;version:number;ownerId:string;scope:string;activeMode:MailMode|null;nextAt:string|null;createdAt:string}
export type Delivery = { key:string;kind:Recipient['kind'];value:string;email:string;status:'PENDING'|'SENDING'|'CAPTURED'|'ACCEPTED'|'FAILED'|'SKIPPED';attempts:number;at:string|null;providerId?:string;message?:string }
export type ProgramRun = {
  id:string;planId:string;name:string;ownerId:string;scope:string;mode:MailMode|'test';dueAt:string;reportId:string;
  definition:ReportDefinition;ready:boolean;leaseUntil:string|null;retryAt:string|null;error:string|null;sentLinkUntil:string;
  generationAttempts:number;deliveries:Delivery[];
}

function civilInstant(day: Date, time: string) {
  const [hour,minute]=time.split(':').map(Number)
  const desired=Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate(),hour,minute)
  const parts=Object.fromEntries(dateTime.formatToParts(new Date(desired)).map(part=>[part.type,Number(part.value)]))
  const shown=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute)
  return new Date(desired+desired-shown)
}

export function nextReportRun(timing: ProgramInput['timing'], after: Date): string {
  const civil = new Date(dateFormat.format(after)+'T00:00:00Z')
  if(timing.frequency==='WEEKLY'){
    const weekday=civil.getUTCDay()||7
    civil.setUTCDate(civil.getUTCDate()+(timing.day-weekday+7)%7)
    const candidate=civilInstant(civil,timing.time)
    if(candidate.getTime()>after.getTime())return candidate.toISOString()
    civil.setUTCDate(civil.getUTCDate()+7)
    return civilInstant(civil,timing.time).toISOString()
  }
  const candidate=(month:number)=>{
    const limit=new Date(Date.UTC(civil.getUTCFullYear(),month+1,0)).getUTCDate()
    return civilInstant(new Date(Date.UTC(civil.getUTCFullYear(),month,Math.min(timing.day,limit))),timing.time)
  }
  const current=candidate(civil.getUTCMonth())
  return (current.getTime()>after.getTime()?current:candidate(civil.getUTCMonth()+1)).toISOString()
}

export function scheduledDefinition(definition:ReportDefinition,timing:ProgramInput['timing'],dueAt:string):ReportDefinition {
  if(definition.template!=='WATCH')return definition
  const day = new Date(dateFormat.format(new Date(dueAt))+'T00:00:00Z')
  const iso=(date:Date)=>date.toISOString().slice(0,10)
  if(timing.frequency==='WEEKLY')return {...definition,from:iso(new Date(day.getTime()-7*864e5)),to:iso(new Date(day.getTime()-864e5))}
  return {...definition,from:iso(new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()-1,1))),to:iso(new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),0)))}
}
