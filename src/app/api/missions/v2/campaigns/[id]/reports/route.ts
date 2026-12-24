import {NextRequest,NextResponse} from 'next/server'
import {db} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {readVisitReport} from '@/lib/missions-v2/reports'
import {reportRights} from '@/lib/missions-v2/report-access'
import type {VisitReport} from '@/lib/missions-v2/report-contract'
import {snapshotStation} from '@/lib/missions-v2/agent'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,page=Number(req.nextUrl.searchParams.get('page')??1)
 if(!Number.isInteger(page)||page<1||page>10000)return NextResponse.json({error:'Page invalide.'},{status:400})
 const campaign=await db.missionCampaignV2.findFirst({where:{tenantId:actor.tenantId,id}})
 if(!campaign)return NextResponse.json({error:'Campagne introuvable.'},{status:404})
 const rights=await reportRights(actor,id)
 if(!rights.read)return NextResponse.json({error:'Consultation réservée au responsable habilité.'},{status:403})
 const status=req.nextUrl.searchParams.get('status')??'SUBMITTED'
 if(!['SUBMITTED','CHANGES_REQUESTED','VALIDATED'].includes(status))return NextResponse.json({error:'Statut de rapport invalide.'},{status:400})
 const where={tenantId:actor.tenantId,campaignId:id,status}
 const [visits,total]=await db.$transaction([db.missionVisitV2.findMany({where,take:10,skip:(page-1)*10,orderBy:[{updatedAt:'desc'},{id:'desc'}]}),db.missionVisitV2.count({where})])
 const reports=await Promise.all(visits.map(async v=>{const event=await db.missionEventV2.findFirst({where:{tenantId:actor.tenantId,campaignId:id,action:'REPORT_SUBMITTED',payload:{path:['visitId'],equals:v.id}},orderBy:[{createdAt:'desc'},{id:'desc'}]}),payload=event?.payload as unknown as {report?:VisitReport}|null,working=await readVisitReport(actor.tenantId,v.id);return {visitId:v.id,version:v.version,station:snapshotStation.safeParse(v.stationSnapshot).data??null,assigneeId:v.assigneeId,status:v.status,canReview:rights.review&&v.assigneeId!==actor.id,report:payload?.report??null,review:working?.review??null}}))
 return NextResponse.json({reports,total,page,pageSize:10})
}))
