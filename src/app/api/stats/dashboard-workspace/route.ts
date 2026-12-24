import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {loadTenantStations} from '@/lib/tenant/stations'
import {serializeStation} from '@/lib/serialize'
import {allows} from '@/lib/tenant/matrix-policy'
import {watchWorkspace} from '@/lib/tenant/watch-workspace'
import type {DashboardWorkspace, DashboardEvent} from '@/lib/dashboard-snapshot'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async()=>{
 const actor=await getSessionUser()
 if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 if(!actor.tenantId||!actor.brandSlug)return NextResponse.json({error:'Ouvrez un espace enseigne pour consulter son pilotage.'},{status:403})
 const watchAvailable=allows(actor.matrix,'watch'),[rows,watch]=await Promise.all([loadTenantStations(actor),watchAvailable?watchWorkspace(actor):null])
 const events:DashboardEvent[]=(watch?.events??[]).filter(e=>!e.archived&&(e.verification==='SUBMITTED'||e.verification==='CONFIRMED')).map(e=>({id:e.id,title:e.title,governorate:e.governorate,governorateCode:e.governorateCode??null,observedAt:e.observedAt,priority:e.priority,verification:e.verification as DashboardEvent['verification'],treatment:e.treatment,type:e.type}))
 const scope=actor.matrix?.stationScope.type==='OWN_NETWORK'?'Votre réseau uniquement':actor.matrix?.stationScope.type==='GOVERNORATS'?'Territoires autorisés par votre Matrice':'Référentiel accessible à votre enseigne'
 const result:DashboardWorkspace={sessionKey:actor.id+':'+actor.matrix?.revision,brand:actor.brandSlug,brandName:actor.brandName??actor.brandSlug,generatedAt:new Date().toISOString(),scope,stations:rows.map(serializeStation),events,watchAvailable,permissions:{stations:allows(actor.matrix,'stations'),competition:allows(actor.matrix,'competition'),watch:watchAvailable}}
 return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
