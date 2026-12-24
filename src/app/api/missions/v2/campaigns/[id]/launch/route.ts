import {NextRequest,NextResponse} from 'next/server'
import {db,platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns} from '@/lib/missions-v2/access'
import {preparationResources} from '@/lib/missions-v2/resources'
import {campaignForm} from '@/lib/missions-v2/template-storage'
import {stationInScope} from '@/lib/tenant/matrix'
import {snapshotStation} from '@/lib/missions-v2/agent'
import {evaluatePresence} from '@/lib/missions-v2/presence'
import {launchInput,tunisDay,MissionWorkflowError} from '@/lib/missions-v2/workflow'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id
 if(!managesCampaigns(actor))return NextResponse.json({error:'Lancement réservé au pilotage habilité.'},{status:403})
 const parsed=launchInput.safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'Version de campagne requise.'},{status:400})
 const row=await db.missionCampaignV2.findFirst({where:{id,tenantId:actor.tenantId}})
 if(!row)return NextResponse.json({error:'Campagne introuvable.'},{status:404})
 const resources=await preparationResources(actor),stations=new Map(resources.stations.map(s=>[s.id,s]))
 try{
  const campaign=await platformDb.$transaction(async tx=>{
   const changed=await tx.missionCampaignV2.updateMany({where:{id,tenantId:actor.tenantId,status:'DRAFT',version:parsed.data.version},data:{status:'LAUNCHED',version:{increment:1}}})
   if(changed.count!==1)throw new MissionWorkflowError('La campagne a changé ou a déjà été lancée. Rechargez-la.')
   const saved=await tx.missionCampaignV2.findFirstOrThrow({where:{id,tenantId:actor.tenantId}})
   if(!saved.dateStart||!saved.dateEnd||saved.dateStart>saved.dateEnd)throw new MissionWorkflowError('Définissez une période complète et ordonnée.')
   if(saved.dateEnd.toISOString().slice(0,10)<tunisDay(new Date()))throw new MissionWorkflowError('La période de campagne est déjà terminée.')
   const template=await campaignForm(actor.tenantId,id,tx)
   if(!template?.questions.length)throw new MissionWorkflowError('Choisissez et enregistrez un formulaire avant le lancement.')
   const visits=await tx.missionVisitV2.findMany({where:{tenantId:actor.tenantId,campaignId:id,status:{not:'CANCELLED'}}})
   if(!visits.length)throw new MissionWorkflowError('Ajoutez au moins une visite.')
   for(const visit of visits){
    const station=stations.get(visit.stationId),snapshot=snapshotStation.safeParse(visit.stationSnapshot)
    if(!station||!snapshot.success||Object.entries(station).some(([key,value])=>(snapshot.data as Record<string,unknown>)[key]!==value))throw new MissionWorkflowError('Une fiche station a changé ou est hors périmètre. Enregistrez à nouveau la préparation.')
    if(evaluatePresence(station,{latitude:station.lat,longitude:station.lng,accuracy:0,capturedAt:Date.now()},Date.now()).reason==='STATION_LOCATION_UNAVAILABLE')throw new MissionWorkflowError('Vérifiez les coordonnées de toutes les stations avant le lancement.')
    if(visit.status!=='ASSIGNED'||!visit.assigneeId)throw new MissionWorkflowError('Toutes les visites doivent avoir un exécutant.')
    for(const userId of [visit.assigneeId,visit.coordinatorId].filter((v):v is string=>Boolean(v))){
     const scope=resources.scopes.get(userId)
     if(!scope||!stationInScope(scope,{brandId:station.brandId,gouvernorat:station.governorat},actor.tenantId))throw new MissionWorkflowError('Un intervenant est inactif, non habilité ou hors de son périmètre. Révisez les affectations.')
    }
   }
   await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:id,actorId:actor.id,action:'CAMPAIGN_LAUNCHED',payload:{version:saved.version,visitCount:visits.length,templateId:template.id}}})
   return {...saved,template}
  },{timeout:30000})
  return NextResponse.json({campaign})
 }catch(e){if(e instanceof MissionWorkflowError)return NextResponse.json({error:e.message},{status:e.status});throw e}
}))
