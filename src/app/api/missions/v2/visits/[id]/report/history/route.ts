import {NextRequest,NextResponse} from 'next/server'
import {db} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {reportRights} from '@/lib/missions-v2/report-access'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id,page=Number(req.nextUrl.searchParams.get('page')??1)
 if(!Number.isInteger(page)||page<1||page>10000)return NextResponse.json({error:'Page invalide.'},{status:400})
 const visit=await db.missionVisitV2.findFirst({where:{tenantId:actor.tenantId,id,status:{not:'CANCELLED'}}})
 if(!visit)return NextResponse.json({error:'Rapport introuvable.'},{status:404})
 if(visit.assigneeId!==actor.id&&!(await reportRights(actor,visit.campaignId)).read)return NextResponse.json({error:'Consultation réservée à l’auteur et au responsable habilité.'},{status:403})
 const where={tenantId:actor.tenantId,campaignId:visit.campaignId,action:{in:['REPORT_SUBMITTED','REPORT_VALIDATED','REPORT_CHANGES_REQUESTED']},payload:{path:['visitId'],equals:id}}
 const [events,total]=await db.$transaction([db.missionEventV2.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*10,take:10,select:{id:true,action:true,createdAt:true,payload:true}}),db.missionEventV2.count({where})])
 return NextResponse.json({events,total,page,pageSize:10})
}))
