import {NextRequest,NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {stationInScope} from '@/lib/tenant/matrix'
import {missionActor} from './access'
import {assignedVisit,agentVisitDto} from './agent'
import {campaignForm} from './template-storage'
import {readVisitReport,persistVisitReport,reportDraftInput,reportSubmitInput,checkReportAnswers,type VisitReport} from './reports'
import {MissionWorkflowError} from './workflow'
import {answersChanged} from './report-contract'
import {surveyPeriodErrors,surveyLocalNow} from './louage-surveys'

export type ReportContext={params:Promise<{id:string}>}
export async function agentReportRead(_req:NextRequest,c:ReportContext){
 const actor=missionActor(await getSessionUser()),id=(await c.params).id
 const result=await platformDb.$transaction(async tx=>{
  const visit=await tx.missionVisitV2.findFirst({where:{id,tenantId:actor.tenantId,assigneeId:actor.id,status:{not:'CANCELLED'}}})
  if(!visit)return null
  return {report:await readVisitReport(actor.tenantId,id,tx),version:visit.version,status:visit.status}
 },{isolationLevel:'RepeatableRead'})
 return result?NextResponse.json(result):NextResponse.json({error:'Visite introuvable dans vos affectations.'},{status:404})
}
export async function agentReportWrite(req:NextRequest,c:ReportContext,submit=false){
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,row=await assignedVisit(actor,id)
 if(!row)return NextResponse.json({error:'Visite introuvable dans vos affectations.'},{status:404})
 const raw=await req.json().catch(()=>null),parsed=(submit?reportSubmitInput:reportDraftInput).safeParse(raw)
 if(!parsed.success)return NextResponse.json({error:'Rapport invalide : version, réponses prévues et commentaires de 300 caractères maximum.'},{status:400})
 try{
  const result=await platformDb.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "MissionCampaignV2" WHERE "tenantId"=${actor.tenantId} AND "id"=${row.campaignId} FOR UPDATE`
   const campaign=await tx.missionCampaignV2.findFirst({where:{tenantId:actor.tenantId,id:row.campaignId}})
   if(!campaign||campaign.status!=='LAUNCHED')throw new MissionWorkflowError('La campagne ne permet plus la saisie ou l’envoi de rapports.')
   const visit=await tx.missionVisitV2.findFirst({where:{id,tenantId:actor.tenantId,assigneeId:actor.id}})
   if(!visit||!['IN_PROGRESS','CHANGES_REQUESTED'].includes(visit.status)||visit.version!==parsed.data.version)throw new MissionWorkflowError('La visite a changé ou le rapport est déjà envoyé. Rechargez-le avant toute nouvelle action.')
   const station=agentVisitDto({...visit,campaign}).station
   if(!station||!stationInScope(actor.matrix,{brandId:station.brandId,gouvernorat:station.governorat},actor.tenantId))throw new MissionWorkflowError('Cette station dépasse votre périmètre actuel.',403)
   const template=await campaignForm(actor.tenantId,campaign.id,tx)
   if(!template)throw new MissionWorkflowError('Le formulaire conservé de cette campagne est indisponible.')
   const before=await readVisitReport(actor.tenantId,id,tx)
   if(submit&&!before)throw new MissionWorkflowError('Enregistrez le brouillon avant de l’envoyer.',422)
   if(submit&&visit.status==='CHANGES_REQUESTED'){
    if(before?.submittedAt)throw new MissionWorkflowError('Enregistrez vos corrections avant le nouvel envoi.',422)
    const previous=await tx.missionEventV2.findFirst({where:{tenantId:actor.tenantId,campaignId:visit.campaignId,action:'REPORT_SUBMITTED',payload:{path:['visitId'],equals:id}},orderBy:[{createdAt:'desc'},{id:'desc'}]})
    const submitted=previous?.payload as unknown as {report?:VisitReport}|null
    if(!submitted?.report||!answersChanged(submitted.report.answers,before!.answers))throw new MissionWorkflowError('Modifiez au moins une réponse ou un commentaire pour répondre à la demande de correction.',422)
   }
   const answers=submit?before!.answers:reportDraftInput.parse(raw).answers
   const checked=checkReportAnswers(template,answers,submit)
   if(!checked.valid)throw new MissionWorkflowError(checked.errors.join(' · '),422)
   const periodErrors=surveyPeriodErrors(template.id,answers,campaign.dateStart?.toISOString().slice(0,10)??null,campaign.dateEnd?.toISOString().slice(0,10)??null,submit?surveyLocalNow():undefined)
   if(periodErrors.length)throw new MissionWorkflowError(periodErrors.join(' · '),422)
   const now=new Date().toISOString(),report:VisitReport={template,answers,authorId:actor.id,updatedAt:now,submittedAt:submit?now:null,review:submit?null:before?.review??null}
   const status=submit?'SUBMITTED':visit.status,changed=await tx.missionVisitV2.updateMany({where:{id,tenantId:actor.tenantId,assigneeId:actor.id,status:visit.status,version:parsed.data.version},data:{status,version:{increment:1}}})
   if(changed.count!==1)throw new MissionWorkflowError('Une autre demande a déjà modifié ce rapport.')
   await persistVisitReport(tx,actor.tenantId,id,report)
   await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:campaign.id,actorId:actor.id,action:submit?'REPORT_SUBMITTED':'REPORT_DRAFT_SAVED',payload:{visitId:id,version:visit.version+1,...(submit?{report}:{before:before?.answers??[],after:answers})}}})
   return {report,version:visit.version+1,status}
  },{timeout:15000})
  return NextResponse.json(result)
 }catch(e){if(e instanceof MissionWorkflowError)return NextResponse.json({error:e.message},{status:e.status});throw e}
}
