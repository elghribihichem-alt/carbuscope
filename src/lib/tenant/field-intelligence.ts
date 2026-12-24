import type {Prisma} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import type {VisitReport} from '@/lib/missions-v2/report-contract'
import {observation} from '@/lib/missions-v2/contracts'
import {operationalVisitVisibility} from '@/lib/missions-v2/access'
import {allows} from './matrix-policy'
import {stationInScope} from './matrix'
import {reputationReference,basicStation} from './reputation'
import {filterIntelligenceStations,reviewPeriod,type IntelligenceFilters} from '@/lib/intelligence'
export const FIELD_THEMES=['CLEANLINESS','SERVICES','WELCOME','WAITING','WATCH'] as const
type FieldAnswer={questionId:string;label:string;theme:string;kind:string;value:string|number|null;comment:string}
export function projectFieldReport(raw:unknown){
 if(!raw||typeof raw!=='object')return null;const report=raw as VisitReport
 if(!report.template||!Array.isArray(report.template.questions)||!Array.isArray(report.answers)||!report.submittedAt||report.review?.decision!=='VALIDATED'||!report.review.submissionEventId||!report.review.reviewedAt||report.authorId===report.review.reviewedBy)return null
 const received=new Date(report.submittedAt),validated=new Date(report.review.reviewedAt);if(!Number.isFinite(received.getTime())||!Number.isFinite(validated.getTime())||validated<received)return null
 const answers:FieldAnswer[]=[]
 for(const rawAnswer of report.answers){const a=observation.safeParse(rawAnswer);if(!a.success)return null;const q=report.template.questions.find(q=>q.id===a.data.questionId);if(!q||!FIELD_THEMES.some(t=>t===q.theme))continue;const result=a.data.result;if(!['NOT_APPLICABLE','NOT_OBSERVED'].includes(result.kind)&&result.kind!==q.kind)return null;answers.push({questionId:q.id,label:q.label,theme:q.theme,kind:result.kind,value:result.kind==='CHOICE'?q.choiceLabels?.[result.value]??result.value:'value'in result?result.value:null,comment:a.data.comment})}
 if(!answers.length)return null
 return {templateId:report.template.id,templateVersion:report.template.version,templateName:report.template.name,submittedAt:report.submittedAt,validatedAt:report.review.reviewedAt,answers}
}
export type FieldReport=NonNullable<ReturnType<typeof projectFieldReport>>&{id:string;campaignId:string;campaignTitle:string;station:ReturnType<typeof basicStation>}
type Reader=Pick<Prisma.TransactionClient,'missionVisitV2'|'tenantCatalogValue'|'station'>
/** Périmètre : le lieu ACTUEL de la station (codes), l'enseigne du jour de la visite. Le nom figé ne sert que sans code. */
type LieuCode={governorateCode?:string|null;delegationCode?:string|null}|null|undefined
const visiteDansPerimetre=(actor:SessionUser,snapshot:{brandId?:string|null;governorat?:string}|null,lieu:LieuCode)=>Boolean(snapshot&&typeof snapshot.governorat==='string'&&stationInScope(actor.matrix,{brandId:snapshot.brandId,gouvernorat:snapshot.governorat,governorateCode:lieu?.governorateCode,delegationCode:lieu?.delegationCode},actor.tenantId))
export async function validatedFieldSource(actor:SessionUser,id:string,stationId:string,client:Reader=platformDb){
 if(!actor.tenantId||!allows(actor.matrix,'watch')||!allows(actor.matrix,'missions'))return null
 const visit=await client.missionVisitV2.findFirst({where:{...operationalVisitVisibility(actor as SessionUser&{tenantId:string}),id,stationId,status:'VALIDATED'},include:{campaign:{select:{id:true,title:true}}}})
 if(!visit)return null
 const snapshot=visit.stationSnapshot as {brandId?:string|null;governorat?:string}|null;if(!visiteDansPerimetre(actor,snapshot,await client.station.findUnique({where:{id:stationId},select:{governorateCode:true,delegationCode:true}})))return null
 const record=await client.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'MISSION_VISIT_REPORT',entityId:id}}}),report=projectFieldReport(record?.values)
 return report?{...report,id:visit.id,campaignId:visit.campaignId,campaignTitle:visit.campaign.title}:null
}
export async function fieldIntelligence(actor:SessionUser,filters:IntelligenceFilters){
 if(!actor.tenantId||!allows(actor.matrix,'watch'))return {state:'NO_ACCESS' as const,reports:[] as FieldReport[],invalid:0}
 if(!allows(actor.matrix,'missions'))return {state:'MISSIONS_ACCESS_REQUIRED' as const,reports:[] as FieldReport[],invalid:0}
 const {rows,districts}=await reputationReference(actor),stations=filterIntelligenceStations(rows,filters,districts),byId=new Map(stations.map(s=>[s.id,s])),period=reviewPeriod(filters.from,filters.to)
 const visits=await platformDb.missionVisitV2.findMany({where:{...operationalVisitVisibility(actor as SessionUser&{tenantId:string}),stationId:{in:stations.map(s=>s.id)},status:'VALIDATED'},select:{id:true,stationId:true,stationSnapshot:true,campaignId:true,campaign:{select:{title:true}}}})
 const records=visits.length?await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:'MISSION_VISIT_REPORT',entityId:{in:visits.map(v=>v.id)}},select:{entityId:true,values:true}}):[],byVisit=new Map(records.map(r=>[r.entityId,r.values]))
 const reports:FieldReport[]=[];let invalid=0
 for(const v of visits){const report=projectFieldReport(byVisit.get(v.id)),station=byId.get(v.stationId),snapshot=v.stationSnapshot as {brandId?:string|null;governorat?:string}|null
  if(!station||!visiteDansPerimetre(actor,snapshot,station))continue
  if(!report){invalid++;continue}const at=new Date(report.submittedAt);if(at<period.gte||at>=period.lt)continue
  reports.push({...report,id:v.id,campaignId:v.campaignId,campaignTitle:v.campaign.title,station:basicStation(station)})
 }
 return {state:'AVAILABLE' as const,reports:reports.sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt)),invalid}
}
