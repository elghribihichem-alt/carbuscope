import {NextRequest,NextResponse} from 'next/server'
import {db} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {assignedVisitWhere,agentVisitDto,agentCampaignSelect} from '@/lib/missions-v2/agent'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{const actor=missionActor(await getSessionUser()),page=Number(req.nextUrl.searchParams.get('page')??1);if(!Number.isInteger(page)||page<1||page>10000||[...req.nextUrl.searchParams.keys()].some(k=>k!=='page'))return NextResponse.json({error:'Paramètres invalides. L’identité est issue de votre session.'},{status:400});const where=assignedVisitWhere(actor),[rows,total]=await db.$transaction([db.missionVisitV2.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],take:20,skip:(page-1)*20}),db.missionVisitV2.count({where})]);const campaigns=await db.missionCampaignV2.findMany({where:{tenantId:actor.tenantId,id:{in:[...new Set(rows.map(r=>r.campaignId))]}},select:agentCampaignSelect});const byId=new Map(campaigns.map(c=>[c.id,c]));return NextResponse.json({visits:rows.flatMap(row=>{const campaign=byId.get(row.campaignId);return campaign?[agentVisitDto({...row,campaign})]:[]}),total,page,pageSize:20,identity:{id:actor.id,name:actor.name},mode:'VISITS_WORKSPACE'})}))


