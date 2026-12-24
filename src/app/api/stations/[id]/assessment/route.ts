import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {loadTenantStations} from '@/lib/tenant/stations'
import {classificationConfig} from '@/lib/tenant/classification'
import {assessmentSchema} from '@/lib/station-classification'
export const dynamic='force-dynamic'
type Context={params:Promise<{id:string}>}
export const GET=withMatrix(async(_req:Request,ctx:Context)=>{
 const actor=await getSessionUser(),{id}=await ctx.params;if(!actor?.tenantId)return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 if(!(await loadTenantStations(actor)).some(s=>s.id===id))return NextResponse.json({error:'Station introuvable.'},{status:404})
 const [row,config]=await Promise.all([platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'STATION_ASSESSMENT',entityId:id}}}),classificationConfig(actor)])
 return NextResponse.json({config:config.config,configVersion:config.version,assessment:row?.values??null,version:row?.version??0})
})
export const PATCH=withMatrix(async(req:Request,ctx:Context)=>{
 const actor=await getSessionUser(),{id}=await ctx.params;if(!actor?.tenantId||actor.role==='SUPER_ADMIN')return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 if(!(await loadTenantStations(actor)).some(s=>s.id===id))return NextResponse.json({error:'Station introuvable.'},{status:404})
 const body=await req.json().catch(()=>null),parsed=assessmentSchema.safeParse(body?.assessment)
 if(!parsed.success||!Number.isInteger(body?.version)||body.version<0||!Number.isInteger(body?.configVersion))return NextResponse.json({error:parsed.error?.issues[0]?.message??'Version invalide.'},{status:400})
 const result=await platformDb.$transaction(async tx=>{
  const key={tenantId:actor.tenantId!,entityType:'STATION_ASSESSMENT',entityId:id},old=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
  const config=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId!,entityType:'CLASSIFICATION_CONFIG',entityId:'default'}}})
  if((old?.version??0)!==body.version||(config?.version??0)!==body.configVersion)return false
  const values={assessment:parsed.data,assessedBy:actor.name,assessedById:actor.id}
  await tx.tenantCatalogValue.upsert({where:{tenantId_entityType_entityId:key},create:{...key,values},update:{values,version:{increment:1}}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:key.entityType,entityId:id,action:'ASSESS',before:old?.values??{},after:values}})
  return true
 })
 return result?NextResponse.json({ok:true}):NextResponse.json({error:'La grille ou l’évaluation a changé. Rechargez avant de valider.'},{status:409})
})
