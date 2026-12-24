import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {availableTemplates} from '@/lib/missions-v2/library'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async()=>{const actor=missionActor(await getSessionUser());return NextResponse.json({templates:await availableTemplates(actor.tenantId)})}))
