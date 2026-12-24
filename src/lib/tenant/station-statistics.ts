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
import {analyzeStations,filterStations,selectStatisticsRows,nextReportState,type StatisticsDefinition,type StatisticsDocument,type StatisticsSnapshot} from '@/lib/station-statistics'

const entityType='STATION_STATISTICS'
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
export class StatisticsConflict extends Error {}
export function requireStatisticsTenant(actor:SessionUser|null):asserts actor is SessionUser&{tenantId:string}{
 if(!actor?.tenantId||actor.role==='SUPER_ADMIN')throw new TenantScopeError('Connectez-vous à un espace enseigne pour accéder à vos analyses privées.')
}
export async function statisticsSnapshot(actor:SessionUser,definition:StatisticsDefinition):Promise<StatisticsSnapshot>{
 const [stations,territory,population]=await Promise.all([loadTenantStations(actor),loadDistricts(actor),definition.measure==='density'?administrativePopulation():Promise.resolve(null)])
 const rows=filterStations(stations.map(serializeStation),definition.filters,actor.brandSlug,territory.districts)
 const scoped=selectStatisticsRows(rows,definition,territory.districts)
 return {schemaVersion:1,tenantName:actor.brandName??actor.brandSlug??'Enseigne',definition,result:analyzeStations(rows,definition,territory.districts,actor.brandSlug,population?.populations??null),stationIds:scoped.map(s=>s.id),generatedAt:new Date().toISOString(),source:'Référentiel BLACK BARIL et personnalisations privées de l’enseigne. Réseau réel partiel ; fichiers fournis, provenance conservée dans les fiches ; dates de vérification déclarées, non certifiées.',districts:territory.districts}
}
export async function assertSnapshotScope(actor:SessionUser,snapshot:StatisticsSnapshot|null){
 if(!snapshot)return
 const ids=new Set((await loadTenantStations(actor)).map(s=>s.id))
 if(snapshot.stationIds.some(id=>!ids.has(id)))throw new TenantScopeError('Ce rapport contient des stations hors de votre périmètre actuel. Son accès est suspendu.')
}
export async function readStatisticsDocuments(actor:SessionUser){
 requireStatisticsTenant(actor)
 const rows=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType},orderBy:{updatedAt:'desc'}})
 let canReports=false
 try{await requireMatrix(actor,'reports','read');canReports=true}catch(error){if(!(error instanceof TenantScopeError))throw error}
 const stationIds=new Set((await loadTenantStations(actor)).map(s=>s.id))
 return rows.map(r=>({...r.values as unknown as StatisticsDocument,version:r.version})).filter(d=>d.ownerId===actor.id&&(d.kind==='analysis'||canReports)&&(!d.snapshot||d.snapshot.stationIds.every(id=>stationIds.has(id))))
}
export async function readStatisticsDocument(actor:SessionUser,id:string){
 requireStatisticsTenant(actor)
 const row=await platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType,entityId:id}}})
 const doc=row?{...row.values as unknown as StatisticsDocument,version:row.version}:null
 if(!doc||doc.ownerId!==actor.id)return null
 if(doc.kind==='report')await requireMatrix(actor,'reports','read')
 await assertSnapshotScope(actor,doc.snapshot)
 return doc
}
export async function createStatisticsDocument(actor:SessionUser,input:{kind:'analysis'|'report';title:string;definition:StatisticsDefinition;parentId?:string}){
 requireStatisticsTenant(actor)
 await requireMatrix(actor,input.kind==='report'?'reports':'stations','create')
 if(input.parentId&&input.kind!=='report')throw new StatisticsConflict('La révision doit être un rapport.')
 const parent=input.parentId?await readStatisticsDocument(actor,input.parentId):null
 if(input.parentId&&(!parent||parent.kind!=='report'||!['FINAL','ARCHIVED'].includes(parent.state)))throw new StatisticsConflict('Seul un rapport finalisé ou archivé peut être révisé.')
 const now=new Date().toISOString(),doc:StatisticsDocument={id:randomUUID(),kind:input.kind,title:input.title,ownerId:actor.id,ownerName:actor.name,version:1,state:parent?'DRAFT':'INITIAL',definition:input.definition,snapshot:input.kind==='report'?await statisticsSnapshot(actor,input.definition):null,parentId:parent?.id??null,createdAt:now,updatedAt:now}
 await platformDb.$transaction(async tx=>{
  await tx.tenantCatalogValue.create({data:{tenantId:actor.tenantId,entityType,entityId:doc.id,kind:'PRIVATE',values:json(doc)}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType,entityId:doc.id,action:parent?'REVISE':'CREATE',before:parent?json({id:parent.id,version:parent.version}):{},after:json(doc)}})
 })
 return doc
}
export async function changeStatisticsDocument(actor:SessionUser,input:{id:string;version:number;action:'refresh'|'draft'|'finalize'|'archive'|'update';title?:string;definition?:StatisticsDefinition}){
 requireStatisticsTenant(actor)
 const old=await readStatisticsDocument(actor,input.id)
 if(!old)throw new StatisticsConflict('Document introuvable dans votre espace personnel.')
 await requireMatrix(actor,old.kind==='report'?'reports':'stations','update')
 if(old.version!==input.version)throw new StatisticsConflict('Une autre modification a eu lieu. Rechargez le document.')
 const state=old.kind==='analysis'?old.state:nextReportState(old.state,input.action)
 if(old.kind==='analysis'?input.action!=='update':!state)throw new StatisticsConflict('Cette transition est interdite. Un rapport finalisé ne peut plus être modifié.')
 const definition=old.kind==='analysis'?input.definition??old.definition:old.definition
 const snapshot=old.kind==='report'&&input.action!=='archive'?await statisticsSnapshot(actor,definition):old.snapshot
 const doc:StatisticsDocument={...old,title:old.kind==='analysis'?input.title??old.title:old.title,definition,snapshot,state:state!,version:old.version+1,updatedAt:new Date().toISOString()}
 await platformDb.$transaction(async tx=>{
  const updated=await tx.tenantCatalogValue.updateMany({where:{tenantId:actor.tenantId,entityType,entityId:old.id,version:input.version},data:{values:json(doc),version:{increment:1}}})
  if(updated.count!==1)throw new StatisticsConflict('Une autre modification a eu lieu. Rechargez le document.')
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType,entityId:old.id,action:input.action.toUpperCase(),before:json(old),after:json(doc)}})
 })
 return doc
}
