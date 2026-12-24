import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {loadRoadReferences} from '@/lib/tenant/road-references'
import {roadReferencesSchema,parseRoadLinks} from '@/lib/station-roads'
export const dynamic='force-dynamic'
export const GET=withMatrix(async()=>NextResponse.json(await loadRoadReferences(await getSessionUser())))
export const PATCH=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser()
 if(!actor?.tenantId||actor.role==='SUPER_ADMIN')return NextResponse.json({error:'Administration de l’enseigne requise.'},{status:403})
 const body=await req.json().catch(()=>null),parsed=roadReferencesSchema.safeParse(body?.references)
 if(!parsed.success||!Number.isInteger(body?.version)||body.version<0)return NextResponse.json({error:parsed.error?.issues[0]?.message??'Version invalide.'},{status:400})
 const [base,overrides]=await Promise.all([platformDb.station.findMany({select:{roadLinks:true}}),platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:'STATION'},select:{values:true}})])
 const used=[...base.flatMap(row=>parseRoadLinks(row.roadLinks)),...overrides.flatMap(row=>parseRoadLinks((row.values as {roadLinks?:unknown})?.roadLinks))]
 if(used.some(link=>!parsed.data.includes(link.code)))return NextResponse.json({error:'Un axe rattaché à une station ne peut pas être retiré du référentiel.'},{status:409})
 try{const saved=await platformDb.$transaction(async tx=>{
  const key={tenantId:actor.tenantId!,entityType:'ROAD_REFERENCES_CONFIG',entityId:'default'},old=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
  if((old?.version??0)!==body.version)return false
  const values={references:parsed.data}
  if(old){const changed=await tx.tenantCatalogValue.updateMany({where:{...key,version:body.version},data:{values,version:{increment:1}}});if(!changed.count)return false}else await tx.tenantCatalogValue.create({data:{...key,values}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:key.entityType,entityId:'default',action:'UPDATE',before:old?.values??{},after:values}})
  return true
 });return saved?NextResponse.json({ok:true}):NextResponse.json({error:'Le référentiel a changé. Rechargez avant d’enregistrer.'},{status:409})}catch{return NextResponse.json({error:'Le référentiel a changé. Rechargez avant d’enregistrer.'},{status:409})}
})
