import {randomUUID} from 'node:crypto'
import type {Prisma} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {serializeStation} from '@/lib/serialize'
import {loadTenantStations} from './stations'
import {loadDistricts} from './districts'
import {administrativePopulation} from '@/lib/administrative-reference'
import {requireMatrix} from './matrix'
import {TenantScopeError} from './prisma-scope'
import {analyzeStations,filterStations,selectStatisticsRows,type StatisticsDefinition,type StatisticsDocument,type StatisticsSnapshot} from '@/lib/station-statistics'

const entityType='STATION_STATISTICS'
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
export function requireStatisticsTenant(actor:SessionUser|null):asserts actor is SessionUser&{tenantId:string}{
 if(!actor?.tenantId||actor.role==='SUPER_ADMIN')throw new TenantScopeError('Connectez-vous à un espace enseigne pour accéder à vos analyses privées.')
}
export async function statisticsSnapshot(actor:SessionUser,definition:StatisticsDefinition):Promise<StatisticsSnapshot>{
 const [stations,territory,population]=await Promise.all([loadTenantStations(actor),loadDistricts(actor),definition.measure==='density'?administrativePopulation():Promise.resolve(null)])
 const rows=filterStations(stations.map(serializeStation),definition.filters,actor.brandSlug,territory.districts)
 const scoped=selectStatisticsRows(rows,definition,territory.districts)
 return {schemaVersion:1,tenantName:actor.brandName??actor.brandSlug??'Enseigne',definition,result:analyzeStations(rows,definition,territory.districts,actor.brandSlug,population?.populations??null),stationIds:scoped.map(s=>s.id),generatedAt:new Date().toISOString(),source:'Référentiel BLACK BARIL et personnalisations privées de l’enseigne. Réseau réel partiel ; fichiers fournis, provenance conservée dans les fiches ; dates de vérification déclarées, non certifiées.',districts:territory.districts}
}
export async function readStatisticsDocuments(actor:SessionUser){
 requireStatisticsTenant(actor)
 const rows=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType},orderBy:{updatedAt:'desc'}})
 return rows.map(r=>({...r.values as unknown as StatisticsDocument,version:r.version})).filter(d=>d.ownerId===actor.id&&d.kind==='analysis')
}
export async function createStatisticsDocument(actor:SessionUser,input:{title:string;definition:StatisticsDefinition}){
 requireStatisticsTenant(actor)
 await requireMatrix(actor,'stations','create')
 const now=new Date().toISOString(),doc:StatisticsDocument={id:randomUUID(),kind:'analysis',title:input.title,ownerId:actor.id,ownerName:actor.name,version:1,definition:input.definition,createdAt:now,updatedAt:now}
 await platformDb.$transaction(async tx=>{
  await tx.tenantCatalogValue.create({data:{tenantId:actor.tenantId,entityType,entityId:doc.id,kind:'PRIVATE',values:json(doc)}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType,entityId:doc.id,action:'CREATE',before:{},after:json(doc)}})
 })
 return doc
}
