import {randomUUID,createHash} from 'node:crypto'
import type {Prisma,PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {STATUS_LABELS} from '@/lib/types'
import {serializeStation} from '@/lib/serialize'
import {dashboardSnapshot} from '@/lib/dashboard-snapshot'
import {cleGouvernorat} from '@/lib/territoire/gouvernorats'
import {cleGouvStation} from '@/lib/territoire/station'
import {WATCH_TYPES,cleGouvVeille,observationDay} from '@/lib/watch-workspace'
import {allows} from './matrix-policy'
import {requireMatrix,resolveMatrixAccess} from './matrix'
import {TenantScopeError} from './prisma-scope'
import {loadTenantStations} from './stations'
import {loadDistricts} from './districts'
import {reportMaps} from './report-map'
import {reportCharts} from '@/lib/report-visuals'
import {catalogValues,objectValues} from './catalog'
import {watchWorkspace} from './watch-workspace'
import {REPORT_CENTER_KIND,reportTransition,signature,sourceModule,type ReportDefinition,type CenterReport,type ReportSnapshot,type ReportPlan} from '@/lib/report-center'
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
export async function centerSnapshot(actor:SessionUser,definition:ReportDefinition):Promise<ReportSnapshot>{
 await access(actor,definition.template)
 const [raw,territory,overrides]=await Promise.all([loadTenantStations(actor),loadDistricts(actor),catalogValues(actor,'STATION')])
 const district=territory.districts.find(d=>d.id===definition.district)
 if(definition.district!=='all'&&!district)throw new TenantScopeError('District inconnu dans votre enseigne.')
 if(district&&definition.governorate!=='all'&&!district.gouvernorats.some(name=>cleGouvernorat(name)===cleGouvernorat(definition.governorate)))throw new TenantScopeError('Ce gouvernorat ne fait pas partie du district sélectionné.')
 const stations=raw.map(serializeStation).filter(s=>(definition.scope==='all'||(definition.scope==='own'?s.brandSlug===actor.brandSlug:s.brandSlug!==actor.brandSlug))&&(!district||district.gouvernorats.some(g=>cleGouvernorat(g)===cleGouvStation(s)))&&(definition.governorate==='all'||cleGouvStation(s)===cleGouvernorat(definition.governorate)))
 const at=new Date().toISOString(),source='Référentiel BLACK BARIL, sources des fiches et personnalisations privées de votre enseigne. Couverture réelle partielle.'
 const snapshot:ReportSnapshot={at,tenantName:actor.brandName??actor.brandSlug??'Enseigne',territory:[district?.name,definition.governorate!=='all'?definition.governorate:null,definition.scope==='own'?'Mon enseigne':definition.scope==='competitors'?'Autres enseignes':'Toutes les enseignes autorisées'].filter(Boolean).join(' · '),period:definition.template==='WATCH'?`${definition.from} au ${definition.to}`:`État du référentiel au ${observationDay(at)}`,source,notes:['Une absence d’information ne constitue pas une absence sur le terrain.','Les décomptes décrivent le référentiel accessible ; ils ne représentent ni les ventes ni des parts de marché en volume.'],stationIds:stations.map(s=>s.id),sections:[]}
 const s=dashboardSnapshot({sessionKey:'',brand:actor.brandSlug??'',brandName:snapshot.tenantName,scope:'',generatedAt:at,stations,events:[],watchAvailable:false,permissions:{stations:true,competition:true,watch:false},declaredFields:Object.fromEntries(overrides.map(e=>[e.entityId,Object.keys(objectValues(e.values))]))})
 if(definition.template==='WATCH'){
  const state=await watchWorkspace(actor),ids=new Set(stations.map(s=>s.id))
  const events=state.events.filter(e=>!e.archived&&e.verification==='CONFIRMED'&&observationDay(e.observedAt)>=definition.from&&observationDay(e.observedAt)<=definition.to&&(e.stationId?ids.has(e.stationId):(definition.scope==='all'||(definition.scope==='own'?e.brand===actor.brandSlug:e.brand!==actor.brandSlug))&&(!district||district.gouvernorats.some(g=>cleGouvernorat(g)===cleGouvVeille(e)))&&(definition.governorate==='all'||cleGouvVeille(e)===cleGouvernorat(definition.governorate)))).sort((a,b)=>b.observedAt.localeCompare(a.observedAt))
  snapshot.notes.push('Les cartes situent le réseau recensé dans le périmètre. Les faits confirmés sont détaillés dans le tableau.','Seuls les faits de veille confirmés sont retenus. Les avis citoyens et les rapports de mission constituent des sources distinctes.','Aucune remontée ne signifie pas absence de changement. Aucun chiffre commercial n’est déduit.')
  snapshot.sections=[{title:'Faits confirmés',columns:['Date','Fait','Type','Gouvernorat','Source','Constat'],rows:events.map(e=>[observationDay(e.observedAt),e.title,WATCH_TYPES[e.type],e.governorate,e.source,e.after])}]
 }else{
  snapshot.sections=[{title:'Synthèse',columns:['Indicateur','Valeur'],rows:[['Stations recensées',stations.length],['Mon enseigne',s.mine.length],['Autres enseignes',s.rivals.length],['Stations localisables',s.located.length],['Trafic moyen de mon enseigne — véh./jour',s.trafficMean??'Non renseigné'],['Stations de mon enseigne avec trafic documenté',s.trafficKnown]]},{title:'Répartition par enseigne',columns:['Enseigne','Stations','Part du référentiel (%)'],rows:s.brands.map(b=>[b.brand,b.stations,Math.round(b.sharePct*10)/10])},{title:'Répartition territoriale',columns:['Gouvernorat','Mon enseigne','Autres enseignes','Total'],rows:s.governorates.map(g=>[g.gouvernorat,g.mine,g.competitors,g.total])},{title:'État du réseau',columns:['État','Mon enseigne','Autres enseignes'],rows:s.statuses.map(row=>[STATUS_LABELS[row.status],row.mine,row.competitors])},{title:'Services documentés',columns:['Service','Mon enseigne : équipées','Mon enseigne : documentées','Autres : équipées','Autres : documentées'],rows:s.services.filter(v=>v.mine.documented||v.rivals.documented).map(v=>[v.name,v.mine.equipped,v.mine.documented,v.rivals.equipped,v.rivals.documented])}]
  const references=new Map<string,{provider:string;file:string;date:string;delivery:string;count:number}>()
  for(const row of stations){const ref={provider:row.source?.provider??'Non renseigné',file:row.source?.file??'Saisie ou provenance non documentée',date:row.source?.declaredSourceDate??'Non renseignée',delivery:row.source?.deliveryDate??'Non renseignée',count:0},key=JSON.stringify([ref.provider,ref.file,ref.date,ref.delivery]),value=references.get(key)??ref;value.count++;references.set(key,value)}
  snapshot.sections.push({title:'Sources et dates déclarées',columns:['Source','Fichier','Date déclarée','Livraison','Stations'],rows:[...references.values()].map(r=>[r.provider,r.file,r.date,r.delivery,r.count])})
  snapshot.notes.push('Les données sont une photographie actuelle, sans reconstitution d’un historique à partir des imports.','Services : les stations non documentées restent hors des dénominateurs. Le trafic inconnu n’est pas un zéro.','Les dates des sources sont déclaratives et ne certifient pas une vérification terrain. Les personnalisations privées sont incluses.')
 }
 const allowed=actor.matrix?.stationScope.type==='GOVERNORATS'?actor.matrix.stationScope.gouvernorats:territory.districts.flatMap(area=>area.gouvernorats)
 const maps=await reportMaps(definition,territory.districts,allowed,stations,actor.brandSlug??'',actor.tenantId)
 snapshot.visuals={version:1,...maps,...reportCharts(definition.template,snapshot.sections)}
 return snapshot
}
async function documents(actor:SessionUser){return platformDb.tenantCatalogValue.findMany({where:{tenantId:tenant(actor),entityType:{in:[REPORT,PLAN]}},orderBy:{updatedAt:'desc'}})}
function visible(actor:SessionUser,d:CenterReport){return allows(actor.matrix,sourceModule(d.definition.template))&&d.scopeSignature===signature(actor.matrix?.stationScope)}
export async function readCenter(actor:SessionUser){
 await requireMatrix(actor,'reports');const [docs,territory,stations]=await Promise.all([documents(actor),loadDistricts(actor),loadTenantStations(actor)]),ids=new Set(stations.map(s=>s.id))
 const reports=docs.filter(r=>r.entityType===REPORT).map(r=>({...r.values as unknown as CenterReport,id:r.entityId,version:r.version})).filter(d=>visible(actor,d)&&(actor.matrix?.stationScope.type==='ALL'||d.snapshot.stationIds.every(id=>ids.has(id))))
 const plans=docs.filter(r=>r.entityType===PLAN).map(r=>r.values as unknown as ReportPlan).filter(p=>allows(actor.matrix,sourceModule(p.definition.template)))
 return {sessionKey:actor.id+':'+actor.matrix?.revision,reports,plans,districts:territory.districts,governorates:[...new Set(stations.map(s=>s.gouvernorat).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr')),templates:Object.keys(REPORT_TEMPLATES_LOCAL).filter(t=>allows(actor.matrix,sourceModule(t as ReportDefinition['template']))),exportTemplates:Object.keys(REPORT_TEMPLATES_LOCAL).filter(t=>allows(actor.matrix,sourceModule(t as ReportDefinition['template']),'export')),permissions:{create:allows(actor.matrix,'reports','create'),update:allows(actor.matrix,'reports','update'),export:allows(actor.matrix,'reports','export')}}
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
 const snapshot=await centerSnapshot(actor,definition),now=new Date().toISOString(),id=randomUUID()
 const doc:CenterReport={id,title,definition,state:parent?'DRAFT':'INITIAL',version:1,authorId:actor.id,author:actor.name,createdAt:now,updatedAt:now,parentId:parent?.id??null,scopeSignature:signature(actor.matrix?.stationScope),snapshot,hash:reportDigest(snapshot)}
 return write(actor,REPORT,id,doc,undefined,parent?'REVISE':'CREATE')
}
export async function changeCenterReport(actor:SessionUser,id:string,version:number,action:string,changes?:{title?:string;definition?:ReportDefinition}){
 await requireMatrix(actor,'reports','update');const old=(await readCenter(actor)).reports.find(d=>d.id===id)
 if(!old)throw new TenantScopeError('Rapport introuvable dans votre périmètre.')
 if(old.version!==version)throw new ReportConflict('Le rapport a changé. Rechargez la bibliothèque.')
 const state=reportTransition(old.state,action);if(!state)throw new ReportConflict('Transition interdite. Un rapport finalisé est immuable ; créez une révision.')
 const definition=action==='update'?changes?.definition??old.definition:old.definition
 const snapshot=action==='refresh'||action==='update'&&changes?.definition?await centerSnapshot(actor,definition):old.snapshot
 const doc:CenterReport={...old,state,definition,title:action==='update'?changes?.title??old.title:old.title,snapshot,hash:reportDigest(snapshot),version:old.version+1,updatedAt:new Date().toISOString(),...(action==='finalize'?{finalizedAt:new Date().toISOString()}:{})}
 return write(actor,REPORT,id,doc,old,action.toUpperCase())
}
export async function exportCenterReport(actor:SessionUser,id:string){await requireMatrix(actor,'reports','export');const doc=(await readCenter(actor)).reports.find(d=>d.id===id);if(!doc)throw new TenantScopeError('Rapport introuvable dans votre périmètre.');await requireMatrix(actor,sourceModule(doc.definition.template),'export');if(!reportSnapshotMatches(doc.snapshot,doc.hash))throw new ReportConflict('Empreinte incohérente : export suspendu.');await platformDb.tenantDataAudit.create({data:{tenantId:tenant(actor),actorId:actor.id,actorName:actor.name,entityType:REPORT,entityId:id,action:'EXPORT',before:{},after:{hash:doc.hash,version:doc.version}}});return doc}
export async function createReportPlan(actor:SessionUser,name:string,definition:ReportDefinition,frequency:ReportPlan['frequency']){await requireMatrix(actor,'reports','create');await access(actor,definition.template);const plan:ReportPlan={id:randomUUID(),name,definition,frequency,createdAt:new Date().toISOString(),author:actor.name,execution:'NOT_CONNECTED'};return write(actor,PLAN,plan.id,plan)}
