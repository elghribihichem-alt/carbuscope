import {socle,SOCLE_LIENS_ROUTIERS} from './socle-cache'
import {platformDb} from '@/lib/db'
import {ROAD_REFERENCES,roadReferencesSchema,parseRoadLinks} from '@/lib/station-roads'
import type {SessionUser} from '@/lib/types'
export async function loadRoadReferences(actor:SessionUser|null){
 const row=actor?.tenantId&&actor.role!=='SUPER_ADMIN'?await platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'ROAD_REFERENCES_CONFIG',entityId:'default'}}}):null
 const result=roadReferencesSchema.safeParse((row?.values as {references?:unknown}|null)?.references)
 const shared= result.success?[]:await socle(SOCLE_LIENS_ROUTIERS,()=>platformDb.station.findMany({select:{roadLinks:true}}))
 return {references:result.success?result.data:[...new Set([...ROAD_REFERENCES,...shared.flatMap(s=>parseRoadLinks(s.roadLinks).map(link=>link.code))])].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true})),version:row?.version??0}
}
