import {NextRequest,NextResponse} from 'next/server'
import {db,platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {reportRights} from '@/lib/missions-v2/report-access'
import {reportReviewInput,checkReportAnswers,type ReportReview} from '@/lib/missions-v2/report-contract'
import {surveyPeriodErrors,surveyLocalNow} from '@/lib/missions-v2/louage-surveys'
import {readVisitReport,persistVisitReport} from '@/lib/missions-v2/reports'
import {MissionWorkflowError} from '@/lib/missions-v2/workflow'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,row=await db.missionVisitV2.findFirst({where:{tenantId:actor.tenantId,id}})
 if(!row)return NextResponse.json({error:'Rapport introuvable.'},{status:404})
 if(!(await reportRights(actor,row.campaignId)).review)return NextResponse.json({error:'Décision réservée au responsable habilité.'},{status:403})
 const parsed=reportReviewInput.safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message??'Décision invalide.'},{status:400})
 try{
  const result=await platformDb.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "MissionCampaignV2" WHERE "tenantId"=${actor.tenantId} AND "id"=${row.campaignId} FOR UPDATE`
   const campaign=await tx.missionCampaignV2.findFirst({where:{tenantId:actor.tenantId,id:row.campaignId}})
   if(campaign?.status!=='LAUNCHED')throw new MissionWorkflowError('Cette campagne ne permet plus de décision sur les rapports.')
   const visit=await tx.missionVisitV2.findFirst({where:{tenantId:actor.tenantId,id}})
   if(!visit||visit.status!=='SUBMITTED'||visit.version!==parsed.data.version)throw new MissionWorkflowError('Le rapport a changé ou a déjà reçu une décision. Actualisez la liste.')
   if(visit.assigneeId===actor.id)throw new MissionWorkflowError('Vous avez réalisé cette visite. Un autre responsable habilité doit examiner votre rapport.',403)
   const report=await readVisitReport(actor.tenantId,id,tx)
   const submission=await tx.missionEventV2.findFirst({where:{tenantId:actor.tenantId,campaignId:visit.campaignId,action:'REPORT_SUBMITTED',payload:{path:['visitId'],equals:id}},orderBy:[{createdAt:'desc'},{id:'desc'}]})
   if(!report?.submittedAt||!submission)throw new MissionWorkflowError('La version envoyée du rapport est indisponible.')
   if(parsed.data.decision==='VALIDATED'){
    const checked=checkReportAnswers(report.template,report.answers,true),periodErrors=surveyPeriodErrors(report.template.id,report.answers,campaign.dateStart?.toISOString().slice(0,10)??null,campaign.dateEnd?.toISOString().slice(0,10)??null,surveyLocalNow())
    if(!checked.valid||periodErrors.length)throw new MissionWorkflowError([...checked.errors,...periodErrors].join(' · '),422)
   }
   const review:ReportReview={decision:parsed.data.decision,reason:parsed.data.reason,reviewedAt:new Date().toISOString(),reviewedBy:actor.id,reviewerName:actor.name,submissionEventId:submission.id}
   const changed=await tx.missionVisitV2.updateMany({where:{tenantId:actor.tenantId,id,status:'SUBMITTED',version:parsed.data.version},data:{status:review.decision,version:{increment:1}}})
   if(changed.count!==1)throw new MissionWorkflowError('Une autre décision a déjà été enregistrée.')
   await persistVisitReport(tx,actor.tenantId,id,{...report,review})
   await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:visit.campaignId,actorId:actor.id,action:review.decision==='VALIDATED'?'REPORT_VALIDATED':'REPORT_CHANGES_REQUESTED',payload:{visitId:id,version:visit.version+1,review}}})
   return {status:review.decision,version:visit.version+1,review}
  },{timeout:15000})
  return NextResponse.json(result)
 }catch(e){if(e instanceof MissionWorkflowError)return NextResponse.json({error:e.message},{status:e.status});throw e}
}))
