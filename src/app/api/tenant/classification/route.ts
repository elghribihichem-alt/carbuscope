import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {classificationConfig} from '@/lib/tenant/classification'
import {classificationConfigSchema,DEFAULT_CLASSIFICATION} from '@/lib/station-classification'
export const dynamic='force-dynamic'
export const GET=withMatrix(async()=>NextResponse.json(await classificationConfig(await getSessionUser())))
export const PATCH=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor?.tenantId||actor.role==='SUPER_ADMIN')return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const body=await req.json().catch(()=>null),parsed=classificationConfigSchema.safeParse(body?.config)
 if(!parsed.success||!Number.isInteger(body?.version)||body.version<0)return NextResponse.json({error:parsed.error?.issues[0]?.message??'Version invalide.'},{status:400})
 const saved=await platformDb.$transaction(async tx=>{
  const key={tenantId:actor.tenantId!,entityType:'CLASSIFICATION_CONFIG',entityId:'default'},old=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
  if((old?.version??0)!==body.version)return false
  await tx.tenantCatalogValue.upsert({where:{tenantId_entityType_entityId:key},create:{...key,values:parsed.data},update:{values:parsed.data,version:{increment:1}}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:key.entityType,entityId:'default',action:'UPDATE',before:old?.values??DEFAULT_CLASSIFICATION,after:parsed.data}})
  return true
 })
 return saved?NextResponse.json({ok:true}):NextResponse.json({error:'Version périmée. Rechargez la grille.'},{status:409})
})
