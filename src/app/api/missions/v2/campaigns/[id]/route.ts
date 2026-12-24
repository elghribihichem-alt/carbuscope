import {linkIntelligenceCases} from '@/lib/tenant/intelligence-cases'
import {NextRequest,NextResponse} from 'next/server'
import {db,platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns,campaignVisibility,visitVisibility,assertCampaignEdit,type CampaignRole} from '@/lib/missions-v2/access'
import {stationInScope} from '@/lib/tenant/matrix'
import {tenantTemplate} from '@/lib/missions-v2/library'
import {campaignForm,persistCampaignForm} from '@/lib/missions-v2/template-storage'
import {preparationInput} from '@/lib/missions-v2/preparation'
import {preparationResources} from '@/lib/missions-v2/resources'
export const dynamic='force-dynamic'
type Context={params:Promise<{id:string}>}
export const GET=withMatrix(withTenantErrors(async(req:NextRequest,c:Context)=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,row=await db.missionCampaignV2.findFirst({where:{...campaignVisibility(actor),id}})
 if(!row)return NextResponse.json({error:'Campagne introuvable.'},{status:404})
 const member=await db.missionMemberV2.findFirst({where:{campaignId:id,userId:actor.id}})
 if(!managesCampaigns(actor)&&!member)return NextResponse.json({error:'Campagne introuvable.'},{status:404})
 const page=Number(req.nextUrl.searchParams.get('page')??1)
 if(!Number.isInteger(page)||page<1||page>10000)return NextResponse.json({error:'Page invalide.'},{status:400})
 const where={campaignId:id,status:{not:'CANCELLED'},...(managesCampaigns(actor)?{}:visitVisibility(actor.id,member!.role as CampaignRole))}
 const [visits,total]=await db.$transaction([db.missionVisitV2.findMany({where,orderBy:{id:'asc'},skip:(page-1)*50,take:50}),db.missionVisitV2.count({where})])
 return NextResponse.json({canReadReports:managesCampaigns(actor)||['MANAGER','REVIEWER'].includes(member?.role??''),campaign:{...row,template:await campaignForm(actor.tenantId,id)},visits,total,page,pageSize:50})
}))
export const PATCH=withMatrix(withTenantErrors(async(req:NextRequest,c:Context)=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,row=await db.missionCampaignV2.findFirst({where:{...campaignVisibility(actor),id}})
 if(!row)return NextResponse.json({error:'Campagne introuvable.'},{status:404})
 const member=await db.missionMemberV2.findFirst({where:{campaignId:id,userId:actor.id}})
 assertCampaignEdit(actor,member?.role as CampaignRole??null)
 const parsed=preparationInput.safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message??'Brouillon invalide.'},{status:400})
 const input=parsed.data
 if(row.version!==input.version||row.status!=='DRAFT')return NextResponse.json({error:'Le brouillon a changé ou ne peut plus être modifié.'},{status:409})
 const existingForm=await campaignForm(actor.tenantId,id)
 const template=input.templateVersionId===undefined?existingForm:input.templateVersionId===null?null:input.templateVersionId===existingForm?.id?existingForm:await tenantTemplate(actor.tenantId,input.templateVersionId)
 if(input.templateVersionId&&!template)return NextResponse.json({error:'Version de formulaire inconnue.'},{status:400})
 const resources=input.visits?await preparationResources(actor):null
 const stationMap=new Map(resources?.stations.map(s=>[s.id,s])),people=new Set(resources?.people.map(p=>p.id))
 if(input.visits?.some(v=>!stationMap.has(v.stationId)||v.assigneeId&&!people.has(v.assigneeId)||v.coordinatorId&&!people.has(v.coordinatorId)))return NextResponse.json({error:'Une station ou un intervenant est absent de votre périmètre autorisé. Rechargez les données.'},{status:403})
 if(input.visits?.some(v=>[v.assigneeId,v.coordinatorId].some(userId=>userId&&!stationInScope(resources?.scopes.get(userId),{brandId:stationMap.get(v.stationId)!.brandId,gouvernorat:stationMap.get(v.stationId)!.governorat},actor.tenantId))))return NextResponse.json({error:'Une affectation dépasse le périmètre territorial autorisé de l’intervenant.'},{status:403})
 const start=input.dateStart===undefined?row.dateStart:input.dateStart?new Date(input.dateStart+'T00:00:00Z'):null,end=input.dateEnd===undefined?row.dateEnd:input.dateEnd?new Date(input.dateEnd+'T00:00:00Z'):null
 if(Boolean(start)!==Boolean(end)||start&&end&&start>end)return NextResponse.json({error:'Période incomplète ou inversée.'},{status:400})
 try{
 // Explicit tenant predicates: atomic batch writes and compound FK checks on the same connection.
 const campaign=await platformDb.$transaction(async tx=>{
  const changed=await tx.missionCampaignV2.updateMany({where:{tenantId:actor.tenantId,id,status:'DRAFT',version:input.version},data:{title:input.title,instructions:input.instructions,dateStart:start,dateEnd:end,version:{increment:1}}})
  if(changed.count!==1)throw Error('CONFLICT')
  const previousVisits=input.visits?await tx.missionVisitV2.findMany({where:{tenantId:actor.tenantId,campaignId:id}}):[],before=previousVisits.filter(v=>v.status!=='CANCELLED'),previousMap=new Map(previousVisits.map(v=>[v.stationId,v]))
  if(input.visits){
   const retained=input.visits.map(v=>v.stationId)
   await tx.missionVisitV2.updateMany({where:{tenantId:actor.tenantId,campaignId:id,stationId:{notIn:retained},status:{not:'CANCELLED'}},data:{status:'CANCELLED',version:{increment:1}}})
   const additions=input.visits.filter(v=>!previousMap.has(v.stationId)).map(v=>({tenantId:actor.tenantId,campaignId:id,stationId:v.stationId,stationSnapshot:stationMap.get(v.stationId)!,assigneeId:v.assigneeId,coordinatorId:v.coordinatorId,status:v.assigneeId?'ASSIGNED':'UNASSIGNED'}))
   if(additions.length)await tx.missionVisitV2.createMany({data:additions})
   for(const v of input.visits){const old=previousMap.get(v.stationId);if(!old)continue;const station=stationMap.get(v.stationId)!,snapshot=old.stationSnapshot as Record<string,unknown>,status=v.assigneeId?'ASSIGNED':'UNASSIGNED';if(old.status!==status||old.assigneeId!==v.assigneeId||old.coordinatorId!==v.coordinatorId||Object.entries(station).some(([k,value])=>snapshot[k]!==value))await tx.missionVisitV2.updateMany({where:{tenantId:actor.tenantId,campaignId:id,id:old.id},data:{stationSnapshot:station,assigneeId:v.assigneeId,coordinatorId:v.coordinatorId,status,version:{increment:1}}})}
   const roles=new Map<string,CampaignRole>()
   for(const v of input.visits){if(v.assigneeId)roles.set(v.assigneeId,'EXECUTOR')}
   for(const v of input.visits){if(v.coordinatorId)roles.set(v.coordinatorId,'COORDINATOR')}
   for(const [userId,role]of roles){const key={tenantId:actor.tenantId,campaignId:id,userId},previous=await tx.missionMemberV2.findUnique({where:{tenantId_campaignId_userId:key}});if(!previous)await tx.missionMemberV2.create({data:{...key,role}});else if(previous.role==='EXECUTOR'||previous.role==='COORDINATOR')await tx.missionMemberV2.update({where:{id:previous.id},data:{role}})}
  }
  if(input.intelligenceCaseIds)await linkIntelligenceCases(tx,actor,input.intelligenceCaseIds,id)
  if(input.templateVersionId!==undefined)await persistCampaignForm(tx,actor.tenantId,id,template)
  const saved=await tx.missionCampaignV2.findFirstOrThrow({where:{tenantId:actor.tenantId,id}})
  await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:id,actorId:actor.id,action:'DRAFT_UPDATED',payload:{before:{template:existingForm,title:row.title,instructions:row.instructions,version:row.version,dateStart:row.dateStart?.toISOString()??null,dateEnd:row.dateEnd?.toISOString()??null,visits:before.map(v=>({stationId:v.stationId,assigneeId:v.assigneeId,coordinatorId:v.coordinatorId}))},after:{template,title:saved.title,instructions:saved.instructions,version:saved.version,dateStart:saved.dateStart?.toISOString()??null,dateEnd:saved.dateEnd?.toISOString()??null,...(input.visits?{visits:input.visits}:{})}}}})
  return saved
 },{timeout:30000})
 return NextResponse.json({campaign:{...campaign,template}})
 }catch(e){if(e instanceof Error&&e.message==='CONFLICT')return NextResponse.json({error:'Le brouillon vient de changer. Rechargez sa version.'},{status:409});throw e}
}))
