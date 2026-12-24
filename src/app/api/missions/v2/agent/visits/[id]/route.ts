import {NextRequest,NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {assignedVisit,agentVisitDto} from '@/lib/missions-v2/agent'
import {campaignForm} from '@/lib/missions-v2/template-storage'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(_req:NextRequest,c:{params:Promise<{id:string}>})=>{const actor=missionActor(await getSessionUser()),row=await assignedVisit(actor,(await c.params).id);if(!row)return NextResponse.json({error:'Visite introuvable dans vos affectations.'},{status:404});return NextResponse.json({visit:agentVisitDto(row),template:await campaignForm(actor.tenantId,row.campaignId),mode:'VISITS_WORKSPACE'})}))

