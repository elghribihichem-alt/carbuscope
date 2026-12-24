import {NextResponse} from 'next/server'
import {z,ZodError} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {intelligenceCases,caseSourceDetails,mutateIntelligenceCase} from '@/lib/tenant/intelligence-cases'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const p=new URL(req.url).searchParams,id=p.get('id');if(!id||id.length>150||[...p.keys()].some(k=>k!=='id'))return NextResponse.json({error:'Identifiant de dossier attendu.'},{status:400});const row=(await intelligenceCases(actor,id))[0];if(!row)return NextResponse.json({error:'Dossier introuvable dans votre périmètre.'},{status:404});return NextResponse.json({case:row,sources:await caseSourceDetails(actor,row)},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})}))
async function mutate(req:Request){const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});try{const schema=req.method==='POST'?z.object({requestId:z.string().uuid(),values:z.unknown()}).strict():z.object({id:z.string().min(1).max(150),version:z.number().int().positive(),values:z.unknown()}).strict(),body=schema.parse(await req.json()),result=await mutateIntelligenceCase(actor,body as Parameters<typeof mutateIntelligenceCase>[1],req.method==='POST');return NextResponse.json(result,{status:'conflict'in result?409:'missing'in result?404:200})}catch(e){if(e instanceof ZodError||e instanceof SyntaxError)return NextResponse.json({error:e instanceof ZodError?e.issues[0]?.message:'Données invalides.'},{status:400});throw e}}
export const POST=withMatrix(withTenantErrors(mutate))
export const PATCH=withMatrix(withTenantErrors(mutate))
