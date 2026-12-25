import {randomUUID,createHash} from 'node:crypto'
import type {Prisma,PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {serializeStation} from '@/lib/serialize'
import {contenuConcurrence,contenuReseau} from '@/lib/report-contents'
import {nomsEnseigne} from '@/lib/territoire/referentiel'
import {cleGouvernorat} from '@/lib/territoire/gouvernorats'
import {cleGouvStation,nomGouvStation} from '@/lib/territoire/station'
import {direAvant,ORDRE,SOURCES,TYPES} from '@/lib/mouvements'
import {allows} from './matrix-policy'
import {requireMatrix,resolveMatrixAccess} from './matrix'
import {TenantScopeError} from './prisma-scope'
import {loadTenantStations} from './stations'
import {loadDistricts} from './districts'
import {reportMaps} from './report-map'
import {reportCharts} from '@/lib/report-visuals'
import {lireMouvements} from './mouvements'
import {REPORT_CENTER_KIND,normaliserDefinition,reportTransition,signature,sourceModule,type ReportDefinition,type CenterReport,type ReportSnapshot,type ReportPlan} from '@/lib/report-center'
export {REPORT_CENTER_KIND} from '@/lib/report-center'
const REPORT=REPORT_CENTER_KIND,PLAN='REPORT_PLAN_V1'
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
const hashSnapshot=(snapshot:ReportSnapshot)=>createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
export function reportDigest(snapshot:ReportSnapshot){
  const canonical=JSON.stringify(snapshot,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)
  return createHash('sha256').update(canonical).digest('hex')
}
export function reportSnapshotMatches(snapshot:ReportSnapshot,hash:string){
  if(reportDigest(snapshot)===hash||hashSnapshot(snapshot)===hash)return true
  if(snapshot.visuals)return false
  const {at,tenantName,period,territory,source,notes,stationIds,sections}=snapshot
  return hashSnapshot({at,tenantName,period,territory,source,notes,stationIds,sections:sections.map(({title,columns,rows})=>({title,columns,rows}))})===hash
}
export class ReportConflict extends Error{}
function tenant(actor:SessionUser){if(!actor.tenantId||actor.role==='SUPER_ADMIN')throw new TenantScopeError('Ouvrez un espace enseigne pour accéder aux rapports privés.');return actor.tenantId}
async function access(actor:SessionUser,template:ReportDefinition['template']){tenant(actor);await requireMatrix(actor,'reports');await requireMatrix(actor,sourceModule(template))}
export async function centerSnapshot(actor:SessionUser,demande:ReportDefinition):Promise<ReportSnapshot>{
 const definition=normaliserDefinition(demande)
 await access(actor,definition.template)
 const [raw,territory,{noms}]=await Promise.all([loadTenantStations(actor),loadDistricts(actor),nomsEnseigne(actor.tenantId)])
 const district=territory.districts.find(d=>d.id===definition.district)
 if(definition.district!=='all'&&!district)throw new TenantScopeError('District inconnu dans votre enseigne.')
 if(district&&definition.governorate!=='all'&&!district.gouvernorats.some(name=>cleGouvernorat(name)===cleGouvernorat(definition.governorate)))throw new TenantScopeError('Ce gouvernorat ne fait pas partie du district sélectionné.')
 const reseau=raw.map(serializeStation),territoire=reseau.filter(s=>(!district||district.gouvernorats.some(g=>cleGouvernorat(g)===cleGouvStation(s)))&&(definition.governorate==='all'||cleGouvStation(s)===cleGouvernorat(definition.governorate)))
 const stations=territoire.filter(s=>definition.scope==='all'||(definition.scope==='own')===(s.brandSlug===actor.brandSlug))
 const at=new Date().toISOString(),marque=actor.brandSlug??'',source='Référentiel BLACK BARIL et modifications de votre enseigne. Recensement encore partiel.'
 const snapshot:ReportSnapshot={at,tenantName:actor.brandName??actor.brandSlug??'Enseigne',territory:[district?.name,definition.governorate!=='all'?noms.get(cleGouvernorat(definition.governorate))??definition.governorate:null,definition.scope==='own'?'Mon enseigne':definition.scope==='competitors'?'Autres enseignes':'Toutes les enseignes autorisées'].filter(Boolean).join(' · '),period:definition.template==='WATCH'?`${definition.from} au ${definition.to}`:`État du référentiel au ${new Date(at).toLocaleDateString('sv-SE',{timeZone:'Africa/Tunis'})}`,source,notes:['Ce sont des nombres de stations, jamais des ventes. Une information absente ne prouve pas une absence sur le terrain.'],stationIds:stations.map(s=>s.id),sections:[]}
 let graphiques=reportCharts([],{title:'',rows:[]})
 if(definition.template==='WATCH'){
  // Mêmes mouvements que la page « Mouvements du marché » : une reprise se lit du côté de l'enseigne qui la fait.
  const ids=new Set(territoire.map(s=>s.id)),lieu=(code:string|null)=>code?noms.get(code)??code:''
  const mouvements=(await lireMouvements(actor)).mouvements.filter(m=>m.le>=definition.from&&m.le<=definition.to&&(definition.scope==='all'||(definition.scope==='own')===(m.enseigne===actor.brandSlug))&&(m.station?ids.has(m.station.id):(!district||district.gouvernorats.some(g=>cleGouvernorat(g)===m.gouvernorat))&&(definition.governorate==='all'||m.gouvernorat===cleGouvernorat(definition.governorate))))
  snapshot.notes.push('La date est celle du constat, pas toujours celle du changement.','Une station pas encore recensée figure au tableau, mais dans aucun compte de stations.','L’absence de mouvement ne prouve pas que rien n’a changé.')
  snapshot.sections=[{title:'Mouvements par nature',columns:['Mouvement','Nombre'],rows:ORDRE.map(t=>[TYPES[t].libelle,mouvements.filter(m=>m.type===t).length])},{title:'Mouvements constatés',columns:['Constaté le','Mouvement','Station','Enseigne','Avant','Lieu','Source'],rows:mouvements.map(m=>[m.le,TYPES[m.type].libelle,m.station?m.nom:`${m.nom} (pas encore recensée)`,m.enseigneNom,direAvant(m),[lieu(m.delegation),lieu(m.gouvernorat)].filter(Boolean).join(', '),SOURCES[m.source]])}]
 }else{
  const contenu=definition.template==='NETWORK'?contenuReseau(territoire,marque,snapshot.tenantName):contenuConcurrence(territoire,reseau,marque,snapshot.tenantName)
  snapshot.sections=contenu.sections;snapshot.notes.push(...contenu.notes,'Le rapport est une photographie du jour : aucun historique n’est reconstitué.')
  graphiques=reportCharts(contenu.territoires,contenu.repartition)
 }
 const allowed=actor.matrix?.stationScope.type==='GOVERNORATS'?actor.matrix.stationScope.gouvernorats:territory.districts.flatMap(area=>area.gouvernorats)
 const maps=await reportMaps(definition,territory.districts,allowed,stations,actor.brandSlug??'',actor.tenantId)
 snapshot.visuals={version:1,...maps,...graphiques}
 return snapshot
}
async function documents(actor:SessionUser){return platformDb.tenantCatalogValue.findMany({where:{tenantId:tenant(actor),entityType:{in:[REPORT,PLAN]}},orderBy:{updatedAt:'desc'}})}
function visible(actor:SessionUser,d:CenterReport){return allows(actor.matrix,sourceModule(d.definition.template))&&d.scopeSignature===signature(actor.matrix?.stationScope)}
export async function readCenter(actor:SessionUser){
 await requireMatrix(actor,'reports');const [docs,territory,stations]=await Promise.all([documents(actor),loadDistricts(actor),loadTenantStations(actor)]),ids=new Set(stations.map(s=>s.id))
 const reports=docs.filter(r=>r.entityType===REPORT).map(r=>({...r.values as unknown as CenterReport,id:r.entityId,version:r.version})).filter(d=>visible(actor,d)&&(actor.matrix?.stationScope.type==='ALL'||d.snapshot.stationIds.every(id=>ids.has(id))))
 const plans=docs.filter(r=>r.entityType===PLAN).map(r=>r.values as unknown as ReportPlan).filter(p=>allows(actor.matrix,sourceModule(p.definition.template)))
 return {sessionKey:actor.id+':'+actor.matrix?.revision,reports,plans,districts:territory.districts,governorates:[...new Map(stations.filter(s=>s.governorateCode).map(s=>[s.governorateCode!,nomGouvStation(s as Parameters<typeof nomGouvStation>[0])]))].map(([code,nom])=>({code,nom})).sort((a,b)=>a.nom.localeCompare(b.nom,'fr')),templates:Object.keys(REPORT_TEMPLATES_LOCAL).filter(t=>allows(actor.matrix,sourceModule(t as ReportDefinition['template']))),exportTemplates:Object.keys(REPORT_TEMPLATES_LOCAL).filter(t=>allows(actor.matrix,sourceModule(t as ReportDefinition['template']),'export')),permissions:{create:allows(actor.matrix,'reports','create'),update:allows(actor.matrix,'reports','update'),export:allows(actor.matrix,'reports','export')}}
}
const REPORT_TEMPLATES_LOCAL={NETWORK:1,COMPETITION:1,WATCH:1}
async function write(actor:SessionUser,entityType:string,id:string,values:CenterReport|ReportPlan,old?:CenterReport,action='CREATE'){
 const tenantId=tenant(actor)
 return platformDb.$transaction(async tx=>{
  const fresh=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
  if(fresh?.revision!==actor.matrix?.revision||!allows(fresh,'reports',old?'update':'create')||!allows(fresh,sourceModule(values.definition.template)))throw new TenantScopeError('Vos droits ont changé. Actualisez votre session.')
  if(old){const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId,entityType,entityId:id,version:old.version},data:{values:json(values),version:{increment:1}}});if(changed.count!==1)throw new ReportConflict('Le rapport a changé. Rechargez la bibliothèque.')}
  else await tx.tenantCatalogValue.create({data:{tenantId,entityType,entityId:id,kind:'PRIVATE',values:json(values)}})
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType,entityId:id,action,before:json(old??{}),after:json(values)}})
  return values
 },{timeout:30000})
}
export async function createCenterReport(actor:SessionUser,title:string,definition:ReportDefinition,parentId?:string){
 await requireMatrix(actor,'reports','create');let parent:CenterReport|undefined
 if(parentId){parent=(await readCenter(actor)).reports.find(r=>r.id===parentId);if(!parent||!['FINAL','ARCHIVED'].includes(parent.state))throw new ReportConflict('Seul un rapport finalisé ou archivé peut être révisé.');definition=parent.definition;title=parent.title}
 definition=normaliserDefinition(definition)
 const snapshot=await centerSnapshot(actor,definition),now=new Date().toISOString(),id=randomUUID()
 const doc:CenterReport={id,title,definition,state:parent?'DRAFT':'INITIAL',version:1,authorId:actor.id,author:actor.name,createdAt:now,updatedAt:now,parentId:parent?.id??null,scopeSignature:signature(actor.matrix?.stationScope),snapshot,hash:reportDigest(snapshot)}
 return write(actor,REPORT,id,doc,undefined,parent?'REVISE':'CREATE')
}
export async function changeCenterReport(actor:SessionUser,id:string,version:number,action:string,changes?:{title?:string;definition?:ReportDefinition}){
 await requireMatrix(actor,'reports','update');const old=(await readCenter(actor)).reports.find(d=>d.id===id)
 if(!old)throw new TenantScopeError('Rapport introuvable dans votre périmètre.')
 if(old.version!==version)throw new ReportConflict('Le rapport a changé. Rechargez la bibliothèque.')
 const state=reportTransition(old.state,action);if(!state)throw new ReportConflict('Transition interdite. Un rapport finalisé est immuable ; créez une révision.')
 const definition=normaliserDefinition(action==='update'?changes?.definition??old.definition:old.definition)
 const snapshot=action==='refresh'||action==='update'&&changes?.definition?await centerSnapshot(actor,definition):old.snapshot
 const doc:CenterReport={...old,state,definition,title:action==='update'?changes?.title??old.title:old.title,snapshot,hash:reportDigest(snapshot),version:old.version+1,updatedAt:new Date().toISOString(),...(action==='finalize'?{finalizedAt:new Date().toISOString()}:{})}
 return write(actor,REPORT,id,doc,old,action.toUpperCase())
}
export async function exportCenterReport(actor:SessionUser,id:string){await requireMatrix(actor,'reports','export');const doc=(await readCenter(actor)).reports.find(d=>d.id===id);if(!doc)throw new TenantScopeError('Rapport introuvable dans votre périmètre.');await requireMatrix(actor,sourceModule(doc.definition.template),'export');if(!reportSnapshotMatches(doc.snapshot,doc.hash))throw new ReportConflict('Empreinte incohérente : export suspendu.');await platformDb.tenantDataAudit.create({data:{tenantId:tenant(actor),actorId:actor.id,actorName:actor.name,entityType:REPORT,entityId:id,action:'EXPORT',before:{},after:{hash:doc.hash,version:doc.version}}});return doc}
export async function createReportPlan(actor:SessionUser,name:string,definition:ReportDefinition,frequency:ReportPlan['frequency']){await requireMatrix(actor,'reports','create');await access(actor,definition.template);const plan:ReportPlan={id:randomUUID(),name,definition,frequency,createdAt:new Date().toISOString(),author:actor.name,execution:'NOT_CONNECTED'};return write(actor,PLAN,plan.id,plan)}
