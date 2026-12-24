import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {districtSchema,loadDistricts,DEFAULT_DISTRICTS} from '@/lib/tenant/districts'
export const dynamic='force-dynamic'
export const GET=withMatrix(async()=>NextResponse.json(await loadDistricts(await getSessionUser())))
export const PATCH=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser()
 if(!actor?.tenantId||actor.role==='SUPER_ADMIN')return NextResponse.json({error:'Une session d’administration de l’enseigne est requise.'},{status:403})
 const body=await req.json().catch(()=>null),parsed=districtSchema.safeParse(body?.districts)
 if(!parsed.success||!Number.isInteger(body?.version)||body.version<0)return NextResponse.json({error:parsed.error?.issues[0]?.message??'Version invalide.'},{status:400})
 const tenantId=actor.tenantId,values={districts:parsed.data}
 const saved=await platformDb.$transaction(async tx=>{
  const key={tenantId,entityType:'DISTRICT_CONFIG',entityId:'default'}
  const old=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
  if((old?.version??0)!==body.version)return false
  if(old){const result=await tx.tenantCatalogValue.updateMany({where:{...key,version:body.version},data:{values,version:{increment:1}}});if(!result.count)return false}
  else await tx.tenantCatalogValue.create({data:{...key,values}})
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType:'DISTRICT_CONFIG',entityId:'default',action:'UPDATE',before:old?.values??{districts:DEFAULT_DISTRICTS},after:values}})
  return true
 })
 return saved?NextResponse.json({ok:true}):NextResponse.json({error:'Le découpage a changé. Rechargez avant d’enregistrer.'},{status:409})
})
