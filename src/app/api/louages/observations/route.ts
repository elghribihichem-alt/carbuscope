import {NextRequest,NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {platformDb} from '@/lib/db'
import {loadTenantStations} from '@/lib/tenant/stations'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {surveyReadScope} from '@/lib/missions-v2/survey-read-scope'
import {REPORT_ENTITY} from '@/lib/missions-v2/reports'
import type {VisitReport} from '@/lib/missions-v2/report-contract'
import {validatedLouageSurvey,surveyPeriodErrors,surveyLocalNow,SURVEY_IDS,type ValidatedLouageSurvey} from '@/lib/missions-v2/louage-surveys'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const actor=missionActor(await getSessionUser()),params=req.nextUrl.searchParams,stationId=params.get('stationId'),cursor=params.get('cursor')
 if([...params.keys()].some(key=>!['stationId','cursor'].includes(key))||!stationId||stationId.length>150||params.getAll('stationId').length!==1||cursor&&cursor.length>150)return NextResponse.json({error:'Station et curseur valides requis ; le périmètre vient de votre session.'},{status:400})
 if(!(await loadTenantStations(actor)).some(station=>station.id===stationId))return NextResponse.json({error:'Station introuvable dans votre périmètre.'},{status:404})
 const where=surveyReadScope(actor,stationId)
 if(cursor&&!await platformDb.missionVisitV2.findFirst({where:{...where,id:cursor},select:{id:true}}))return NextResponse.json({error:'Curseur introuvable dans ce périmètre.'},{status:404})
 const page=await platformDb.missionVisitV2.findMany({where,orderBy:[{updatedAt:'desc'},{id:'desc'}],take:26,...(cursor?{cursor:{id:cursor},skip:1}:{}),select:{id:true,stationId:true,campaignId:true,campaign:{select:{title:true,dateStart:true,dateEnd:true}}}})
 const visits=page.slice(0,25),documents=visits.length?await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:REPORT_ENTITY,entityId:{in:visits.map(visit=>visit.id)}},select:{entityId:true,values:true}}):[]
 const byId=new Map(documents.map(doc=>[doc.entityId,doc.values])),records:ValidatedLouageSurvey[]=[]
 let unavailable=0
 for(const visit of visits){
  const report=byId.get(visit.id) as unknown as VisitReport|null
  if(!report||!SURVEY_IDS.some(id=>id===report.template?.id))continue
  const summary=validatedLouageSurvey(report,{visitId:visit.id,campaignId:visit.campaignId,campaignTitle:visit.campaign.title,stationId:visit.stationId})
  if(!summary||surveyPeriodErrors(report.template.id,report.answers,visit.campaign.dateStart?.toISOString().slice(0,10)??null,visit.campaign.dateEnd?.toISOString().slice(0,10)??null,surveyLocalNow()).length){unavailable++;continue}
  records.push(summary)
 }
 return NextResponse.json({stationId,records,unavailable,hasMore:page.length>25,nextCursor:page.length>25?visits.at(-1)!.id:null,loadedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
