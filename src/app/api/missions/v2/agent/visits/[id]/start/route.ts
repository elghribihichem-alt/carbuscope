import {NextRequest,NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {assignedVisit,agentVisitDto} from '@/lib/missions-v2/agent'
import {evaluatePresence,PRESENCE_MESSAGES} from '@/lib/missions-v2/presence'
import {startInput,withinCampaignPeriod,MissionWorkflowError} from '@/lib/missions-v2/workflow'
import {stationInScope} from '@/lib/tenant/matrix'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,row=await assignedVisit(actor,id)
 if(!row)return NextResponse.json({error:'Visite introuvable dans vos affectations.'},{status:404})
 const parsed=startInput.safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'Version et nouvelle position complète requises.'},{status:400})
 try{
  const visit=await platformDb.$transaction(async tx=>{
   // Shared campaign lock serializes lifecycle changes with an agent start.
   await tx.$queryRaw`SELECT "id" FROM "MissionCampaignV2" WHERE "tenantId"=${actor.tenantId} AND "id"=${row.campaign.id} FOR UPDATE`
   const campaign=await tx.missionCampaignV2.findFirst({where:{tenantId:actor.tenantId,id:row.campaign.id}})
   if(!campaign||campaign.status!=='LAUNCHED')throw new MissionWorkflowError('La campagne doit être lancée avant de démarrer une visite.')
   const current=await tx.missionVisitV2.findFirst({where:{tenantId:actor.tenantId,id,assigneeId:actor.id}})
   if(!current||current.version!==parsed.data.version||current.status!=='ASSIGNED')throw new MissionWorkflowError('La visite a changé ou est déjà démarrée. Rechargez-la.')
   if(!withinCampaignPeriod(campaign.dateStart,campaign.dateEnd,new Date()))throw new MissionWorkflowError('Cette visite est en dehors de la période prévue de la campagne.')
   const station=agentVisitDto({...current,campaign}).station
   if(station&&!stationInScope(actor.matrix,{brandId:station.brandId,gouvernorat:station.governorat},actor.tenantId))throw new MissionWorkflowError('Cette station dépasse votre périmètre actuel.',403)
   const result=evaluatePresence(station,parsed.data.position,Date.now())
   if(!result.eligible)throw new MissionWorkflowError(PRESENCE_MESSAGES[result.reason],422)
   const changed=await tx.missionVisitV2.updateMany({where:{tenantId:actor.tenantId,id,assigneeId:actor.id,status:'ASSIGNED',version:parsed.data.version},data:{status:'IN_PROGRESS',version:{increment:1}}})
   if(changed.count!==1)throw new MissionWorkflowError('Une autre demande a déjà modifié cette visite.')
   await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:campaign.id,actorId:actor.id,action:'VISIT_STARTED',payload:{visitId:id,version:current.version+1,presence:{distanceM:result.distanceM,accuracyM:result.accuracyM,checkedAt:result.checkedAt,policy:result.policy}}}})
   return agentVisitDto({...current,status:'IN_PROGRESS',version:current.version+1,campaign})
  },{timeout:15000})
  return NextResponse.json({visit,message:'Visite démarrée. Vous pouvez maintenant enregistrer votre contrôle puis envoyer le rapport au responsable.'})
 }catch(e){if(e instanceof MissionWorkflowError)return NextResponse.json({error:e.message},{status:e.status});throw e}
}))
