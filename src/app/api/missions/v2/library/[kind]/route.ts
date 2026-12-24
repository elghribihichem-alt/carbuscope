import {NextRequest,NextResponse} from 'next/server'
import {z} from 'zod'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns} from '@/lib/missions-v2/access'
import {preparationResources} from '@/lib/missions-v2/resources'
import {libraryKind,teamInput,agentInput,formInput} from '@/lib/missions-v2/library-contract'
import {libraryEntity,libraryRows,jsonValue} from '@/lib/missions-v2/library'
export const dynamic='force-dynamic'
type Context={params:Promise<{kind:string}>}
export const GET=withMatrix(withTenantErrors(async(_req:NextRequest,c:Context)=>{const actor=missionActor(await getSessionUser()),kind=libraryKind.safeParse((await c.params).kind);if(!kind.success)return NextResponse.json({error:'Bibliothèque inconnue.'},{status:404});if(!managesCampaigns(actor))return NextResponse.json({error:'Pilotage Missions requis.'},{status:403});const records=await libraryRows(actor.tenantId,kind.data);return NextResponse.json({records:records.map(r=>({id:r.entityId,version:r.version,archived:r.kind==='ARCHIVED',values:r.values}))})}))
async function mutate(req:NextRequest,c:Context){
 const actor=missionActor(await getSessionUser()),kind=libraryKind.safeParse((await c.params).kind)
 if(!kind.success)return NextResponse.json({error:'Bibliothèque inconnue.'},{status:404})
 if(!managesCampaigns(actor))return NextResponse.json({error:'Pilotage Missions requis.'},{status:403})
 const envelope=z.object({id:z.string().uuid().optional(),version:z.number().int().positive().optional(),values:z.unknown().optional()}).strict().safeParse(await req.json().catch(()=>null))
 if(!envelope.success)return NextResponse.json({error:'Requête invalide.'},{status:400})
 const input=envelope.data,isNew=req.method==='POST',archive=req.method==='DELETE',id=isNew?crypto.randomUUID():input.id
 if(!id||!isNew&&!input.version)return NextResponse.json({error:'Identifiant et version requis.'},{status:400})
 const key={tenantId:actor.tenantId,entityType:libraryEntity(kind.data),entityId:id}
 const old=isNew?null:await platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
 if(!isNew&&!old)return NextResponse.json({error:'Fiche introuvable.'},{status:404})
 if(old&&(old.version!==input.version||old.kind==='ARCHIVED'))return NextResponse.json({error:'Cette fiche a changé ou est archivée. Rechargez-la.'},{status:409})
 const schema=kind.data==='teams'?teamInput:kind.data==='agents'?agentInput:formInput,parsed=archive?null:schema.safeParse(input.values)
 if(parsed&&!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message??'Fiche invalide.'},{status:400})
 let values:unknown=parsed?.success?parsed.data:old?.values
 if(!archive&&kind.data!=='forms'){
  const resources=await preparationResources(actor,true),allowed=new Set(resources.people.map(p=>p.id)),v=values as Record<string,unknown>
  const ids=kind.data==='agents'?[v.userId]:[v.leaderId,...v.memberIds as string[]].filter(Boolean)
  if(ids.some(userId=>!allowed.has(userId as string)))return NextResponse.json({error:'Un intervenant est absent des comptes actifs habilités de votre enseigne.'},{status:403})
 }
 if(!archive&&kind.data==='forms')values={...values as object,id:crypto.randomUUID(),family:id,version:(old?.version??0)+1,ratingScale:10,commentMax:300,questions:(values as {questions:{id:string}[]}).questions.map(q=>({...q,id:'q-'+crypto.randomUUID()}))}
 try{const record=await platformDb.$transaction(async tx=>{
  // The per-tenant/type advisory lock serializes roster uniqueness checks and writes.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.tenantId+':'+key.entityType}))`
  if(!archive&&kind.data==='agents'){const rows=await tx.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:key.entityType,kind:{not:'ARCHIVED'},entityId:{not:id}}});if(rows.some(r=>(r.values as Record<string,unknown>).userId===(values as Record<string,unknown>).userId))throw Error('DUPLICATE_AGENT')}
  if(isNew)await tx.tenantCatalogValue.create({data:{...key,kind:'PRIVATE',values:jsonValue(values)}})
  else {const changed=await tx.tenantCatalogValue.updateMany({where:{...key,version:input.version,kind:{not:'ARCHIVED'}},data:{kind:archive?'ARCHIVED':'PRIVATE',values:jsonValue(values),version:{increment:1}}});if(changed.count!==1)throw Error('CONFLICT')}
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType:key.entityType,entityId:id,action:archive?'ARCHIVED':isNew?'CREATED':'UPDATED',before:jsonValue(old?.values??{}),after:jsonValue({values,archived:archive})}})
  return tx.tenantCatalogValue.findUniqueOrThrow({where:{tenantId_entityType_entityId:key}})
 },{timeout:15000});return NextResponse.json({record:{id,version:record.version,archived:record.kind==='ARCHIVED',values:record.values}},{status:isNew?201:200})}catch(e){if(e instanceof Error&&['CONFLICT','DUPLICATE_AGENT'].includes(e.message))return NextResponse.json({error:e.message==='CONFLICT'?'La fiche a changé. Rechargez-la.':'Ce compte possède déjà une fiche terrain active.'},{status:409});throw e}
}
export const POST=withMatrix(withTenantErrors(mutate))
export const PATCH=withMatrix(withTenantErrors(mutate))
export const DELETE=withMatrix(withTenantErrors(mutate))
