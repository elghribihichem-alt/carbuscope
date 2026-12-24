import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns} from '@/lib/missions-v2/access'
import {preparationResources} from '@/lib/missions-v2/resources'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async()=>{const actor=missionActor(await getSessionUser());if(!managesCampaigns(actor))return NextResponse.json({error:'Préparation réservée au pilotage Missions.'},{status:403});const {stations,people,allPeople}=await preparationResources(actor);return NextResponse.json({stations,people,allPeople})}))
