import {NextRequest,NextResponse} from 'next/server'
import {db,platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,operationalVisitVisibility} from '@/lib/missions-v2/access'
import {REPORT_ENTITY} from '@/lib/missions-v2/reports'
import type {VisitReport} from '@/lib/missions-v2/report-contract'
import {snapshotStation} from '@/lib/missions-v2/agent'
import {analyseValidatedReports} from '@/lib/missions-v2/workspace'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const actor=missionActor(await getSessionUser())
 if(req.nextUrl.search)return NextResponse.json({error:'Le périmètre est déterminé par votre session.'},{status:400})
 // VALIDATED is terminal in the report workflow. Read only those immutable
 // documents, without holding an interactive transaction across Node scheduling.
 const visits=await db.missionVisitV2.findMany({where:{...operationalVisitVisibility(actor),status:'VALIDATED'},select:{id:true,stationId:true,stationSnapshot:true}})
 const savedDocuments=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:REPORT_ENTITY,entityId:{in:visits.map(v=>v.id)}},select:{entityId:true,values:true}})
 const result={visits,documents:savedDocuments}
 const documents=new Map(result.documents.map(d=>[d.entityId,d.values])),usable:{report:VisitReport;station:{brand:string;governorat:string}}[]=[]
 for(const visit of result.visits){const raw=documents.get(visit.id),station=snapshotStation.safeParse(visit.stationSnapshot);if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.answers)||!raw.template||typeof raw.template!=='object'||Array.isArray(raw.template)||!Array.isArray(raw.template.questions)||!station.success)continue;usable.push({report:raw as unknown as VisitReport,station:station.data})}
 return NextResponse.json({validatedReports:result.visits.length,stations:new Set(result.visits.map(v=>v.stationId)).size,unavailableReports:result.visits.length-usable.length,questions:analyseValidatedReports(usable),updatedAt:new Date().toISOString()})
}))
