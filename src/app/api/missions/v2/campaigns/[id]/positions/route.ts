import {NextRequest,NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns} from '@/lib/missions-v2/access'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(_req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser()),id=(await c.params).id
 if(!managesCampaigns(actor))return NextResponse.json({error:'Suivi réservé au pilotage Missions.'},{status:403})
 const campaign=await platformDb.missionCampaignV2.findFirst({where:{tenantId:actor.tenantId,id}})
 if(!campaign)return NextResponse.json({error:'Mission introuvable.'},{status:404})
 if(campaign.status!=='LAUNCHED')return NextResponse.json({positions:[],checkedAt:new Date().toISOString()})
 const now=Date.now()
 // Opportunistic cleanup: no trajectory history or expired coordinates in the response.
 await platformDb.tenantCatalogValue.updateMany({where:{tenantId:actor.tenantId,entityType:'MISSION_AGENT_POSITION',kind:'PRIVATE',values:{path:['expiresAt'],lte:new Date(now).toISOString()}},data:{kind:'ARCHIVED',values:{},version:{increment:1}}})
 const rows=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:'MISSION_AGENT_POSITION',kind:'PRIVATE'}})
 const candidates=rows.map(r=>r.values as Record<string,unknown>).filter(v=>v.campaignId===id&&typeof v.expiresAt==='string'&&Date.parse(v.expiresAt)>now)
 const visits=await platformDb.missionVisitV2.findMany({where:{tenantId:actor.tenantId,campaignId:id,status:{in:['ASSIGNED','IN_PROGRESS','CHANGES_REQUESTED']}},select:{id:true,assigneeId:true}})
 const positions=candidates.filter(v=>visits.some(visit=>visit.id===v.visitId&&visit.assigneeId===v.userId))
 return NextResponse.json({positions,checkedAt:new Date(now).toISOString()})
}))
