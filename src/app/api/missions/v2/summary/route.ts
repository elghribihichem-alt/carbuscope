import {NextRequest,NextResponse} from 'next/server'
import {db} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,campaignVisibility,operationalVisitVisibility} from '@/lib/missions-v2/access'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const actor=missionActor(await getSessionUser())
 if(req.nextUrl.search)return NextResponse.json({error:'Le périmètre est déterminé par votre session.'},{status:400})
 const [campaigns,visits]=await db.$transaction([db.missionCampaignV2.groupBy({by:['status'],where:campaignVisibility(actor),_count:{_all:true}}),db.missionVisitV2.groupBy({by:['status'],where:operationalVisitVisibility(actor),_count:{_all:true}})],{isolationLevel:'RepeatableRead'})
 return NextResponse.json({campaigns:Object.fromEntries(campaigns.map(c=>[c.status,c._count._all])),visits:Object.fromEntries(visits.map(v=>[v.status,v._count._all])),updatedAt:new Date().toISOString()})
}))
