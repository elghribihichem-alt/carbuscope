import {NextRequest,NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {assignedVisit} from '@/lib/missions-v2/agent'
import {positionInput} from '@/lib/missions-v2/presence'
import {stationInScope} from '@/lib/tenant/matrix'
import {snapshotStation} from '@/lib/missions-v2/agent'
import {z} from 'zod'
export const dynamic='force-dynamic'
type Context={params:Promise<{id:string}>}
export const PATCH=withMatrix(withTenantErrors(async(req:NextRequest,c:Context)=>{
 const actor=missionActor(await getSessionUser()),visit=await assignedVisit(actor,(await c.params).id)
 if(!visit)return NextResponse.json({error:'Visite introuvable.'},{status:404})
 const parsed=z.object({position:positionInput,consent:z.literal(true)}).strict().safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'Position complète et accord de partage requis.'},{status:400})
 const p=parsed.data.position,now=Date.now(),station=snapshotStation.safeParse(visit.stationSnapshot)
 if(visit.campaign.status!=='LAUNCHED'||!['ASSIGNED','IN_PROGRESS','CHANGES_REQUESTED'].includes(visit.status))return NextResponse.json({error:'Le partage nécessite une visite affectée active et une mission lancée.'},{status:409})
 if(!station.success||!stationInScope(actor.matrix,{brandId:station.data.brandId,gouvernorat:station.data.governorat},actor.tenantId))return NextResponse.json({error:'Station hors périmètre.'},{status:403})
 if(p.latitude<30||p.latitude>38||p.longitude<7||p.longitude>13||p.accuracy>1000||now-p.capturedAt>120000||p.capturedAt>now+10000)return NextResponse.json({error:'Position trop ancienne, imprécise ou hors périmètre tunisien.'},{status:422})
 const key={tenantId:actor.tenantId,entityType:'MISSION_AGENT_POSITION',entityId:actor.id},values={campaignId:visit.campaign.id,visitId:visit.id,userId:actor.id,name:actor.name,...p,receivedAt:new Date(now).toISOString(),expiresAt:new Date(now+15*60000).toISOString()}
 await platformDb.tenantCatalogValue.upsert({where:{tenantId_entityType_entityId:key},create:{...key,kind:'PRIVATE',values},update:{values,kind:'PRIVATE',version:{increment:1}}})
 return NextResponse.json({expiresAt:values.expiresAt,message:'Position partagée pendant 15 minutes au maximum.'})
}))
export const DELETE=withMatrix(withTenantErrors(async(_req:NextRequest,_c:Context)=>{const actor=missionActor(await getSessionUser());await platformDb.tenantCatalogValue.updateMany({where:{tenantId:actor.tenantId,entityType:'MISSION_AGENT_POSITION',entityId:actor.id},data:{kind:'ARCHIVED',values:{},version:{increment:1}}});return NextResponse.json({stopped:true})}))
