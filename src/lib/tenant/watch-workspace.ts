import {randomUUID} from 'node:crypto'
import {Prisma,type PrismaClient} from '@prisma/client'
import {resolveMatrixAccess} from './matrix'
import {platformDb} from '@/lib/db'
import {loadCompetitionReference} from './competition-reference'
import {allows,territoirePerimetre} from './matrix-policy'
import {dansTerritoire} from '@/lib/territoire/perimetre'
import {codeGouvernorat} from '@/lib/territoire/gouvernorats'
import {codeGouvStation} from '@/lib/territoire/station'
import {codesLieu} from '@/lib/territoire/rattacher'
import {nomsEnseigne,nomLieu} from '@/lib/territoire/referentiel'
import {eventSchema,ruleSchema,filtersSchema,selectEvents,nextVerification,type WatchEvent,type WatchRule} from '@/lib/watch-workspace'
import type {SessionUser} from '@/lib/types'
import {TenantScopeError} from './prisma-scope'
export const watchKinds={event:'WATCH_EVENT_V2',rule:'WATCH_RULE_V2',report:'WATCH_REPORT_V2'} as const
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
/** Un événement territorial (sans station) est-il dans le périmètre de l'utilisateur ? */
function territoireAutorise(actor:SessionUser,gouvernorat:string|null,delegation:string|null){
 const scope=actor.matrix?.stationScope;if(!scope||scope.type==='ALL')return scope?.type==='ALL'
 const t=territoirePerimetre(scope);return !!t&&dansTerritoire(t,gouvernorat,delegation)
}
export async function watchWorkspace(actor:SessionUser){
 if(!actor.tenantId)throw new TenantScopeError('Une enseigne explicite est requise.')
 const [reference,docs,members,{noms}]=await Promise.all([loadCompetitionReference(actor),platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:{in:Object.values(watchKinds)}}}),platformDb.user.findMany({where:{tenantId:actor.tenantId,active:true},select:{id:true,name:true},orderBy:{name:'asc'}}),nomsEnseigne(actor.tenantId)])
 const codeDe=(v:any):string|null=>v.governorateCode??codeGouvernorat(v.governorate)
 // Lecture : les codes font foi, les noms affichés sont ceux de l'enseigne. Une surveillance sans gouvernorat reste vide.
 const avecNoms=(v:any)=>{if(typeof v.governorate!=='string'||!v.governorate)return v;const g=codeDe(v),d=v.delegationCode??null;return {...v,governorateCode:g,governorate:(g&&noms.get(g))||v.governorate,...(typeof v.delegation==='string'?{delegationCode:d,delegation:(d&&noms.get(d))||v.delegation}:{})}}
 const stationsVues=new Set(reference.stations.map(s=>s.id)),canSee=(v:any)=>v.stationId?stationsVues.has(v.stationId):territoireAutorise(actor,codeDe(v),v.delegationCode??null)
 const entries=docs.map(d=>({...avecNoms(d.values),id:d.entityId,version:d.version,kind:d.entityType})) as any[]
 return {reference,members,events:entries.filter(d=>d.kind===watchKinds.event&&canSee(d)) as WatchEvent[],rules:entries.filter(d=>d.kind===watchKinds.rule&&(actor.matrix?.stationScope.type==='ALL'||d.scopeRevision===actor.matrix?.revision&&d.scopeSignature===JSON.stringify(actor.matrix?.stationScope))) as WatchRule[],reports:entries.filter(d=>d.kind===watchKinds.report&&d.scopeRevision===actor.matrix?.revision&&Array.isArray(d.events)&&d.events.every(canSee)),permissions:{create:allows(actor.matrix,'watch','create'),update:allows(actor.matrix,'watch','update'),manage:allows(actor.matrix,'watch','manage'),export:allows(actor.matrix,'watch','export'),delete:allows(actor.matrix,'watch','delete')},actorId:actor.id}
}
export async function mutateWatch(actor:SessionUser,body:any,create:boolean){
 const state=await watchWorkspace(actor),resource=body?.resource as keyof typeof watchKinds
 if(!Object.hasOwn(watchKinds,resource))throw new TenantScopeError('Objet de veille inconnu.')
 const entityType=watchKinds[resource],entityId=create?randomUUID():String(body.id??'')
 const existing=create?null:await platformDb.tenantCatalogValue.findFirst({where:{tenantId:actor.tenantId!,entityType,entityId}})
 if(!create&&!existing)throw new TenantScopeError('Dossier introuvable dans votre enseigne.')
 const before=existing?.values as any
 if(!create&&(!Number.isInteger(body.version)||body.version!==existing?.version))return {conflict:true}
 if(!create&&resource==='event'&&!state.events.some(e=>e.id===entityId))throw new TenantScopeError('Dossier hors du périmètre courant.')
 if(!create&&resource==='report'&&!state.reports.some(e=>e.id===entityId))throw new TenantScopeError('Rapport hors du périmètre courant.')
 if(!create&&resource==='rule'&&!state.rules.some(e=>e.id===entityId))throw new TenantScopeError('Surveillance hors du périmètre courant.')
 let values:any,action=String(body.action??'SAVE')
 if(resource==='event'){
  if(create||action==='SAVE'){
   if(!create&&(!['DRAFT','REJECTED'].includes(before.verification)||before.authorId!==actor.id))throw new TenantScopeError('Seul l’auteur peut compléter un brouillon ou un dossier retourné.')
   const input=eventSchema.parse(body.values)
   if(Date.parse(input.observedAt)>Date.now())throw new TenantScopeError('La date d’observation ne peut pas être future.')
   const station=state.reference.stations.find(s=>s.id===input.stationId)
   if(input.stationId&&!station)throw new TenantScopeError('Station hors périmètre.')
   // Une station donne son lieu ; sans station, le lieu choisi est vérifié contre le référentiel (refus si inconnu).
   const gouvStation=station?codeGouvStation(station):null
   const lieu=gouvStation?{governorateCode:gouvStation,delegationCode:station?.delegationCode??null}:await codesLieu({governorateCode:codeGouvernorat(input.governorate),gouvernorat:input.governorate,delegationCode:input.delegation||null},{tenantId:actor.tenantId,delegation:'facultative'})
   if(!station&&!territoireAutorise(actor,lieu.governorateCode,lieu.delegationCode))throw new TenantScopeError('Territoire hors périmètre.')
   if(input.ownerId&&!state.members.some(m=>m.id===input.ownerId))throw new TenantScopeError('Responsable hors enseigne.')
   values={...input,...(station?{brand:station.brandSlug}:{}),governorateCode:lieu.governorateCode,delegationCode:lieu.delegationCode,governorate:await nomLieu(null,lieu.governorateCode)??input.governorate,delegation:lieu.delegationCode?await nomLieu(null,lieu.delegationCode)??'':'',authorId:actor.id,author:actor.name,createdAt:before?.createdAt??new Date().toISOString(),verification:'DRAFT',treatment:before?.treatment??'TODO',archived:false}
  }else{
   if(before.archived)throw new TenantScopeError('Dossier archivé.')
   const verification=nextVerification(before.verification,action,state.permissions.manage,before.authorId===actor.id)
   if(verification){if(action==='REJECT'&&(!body.reason||String(body.reason).trim().length<5))throw new TenantScopeError('Précisez le motif du retour.');values={...before,verification,reason:String(body.reason??'').slice(0,300),...(action==='SUBMIT'?{}:{reviewer:actor.name,reviewedAt:new Date().toISOString()})}}
   else if(['FOLLOW','CLOSE'].includes(action)){if(before.verification!=='CONFIRMED')throw new TenantScopeError('Confirmez le fait avant son suivi.');values={...before,treatment:action==='FOLLOW'?'FOLLOWING':'CLOSED'}}
   else if(action==='ARCHIVE'&&state.permissions.delete&&['DRAFT','REJECTED'].includes(before.verification))values={...before,archived:true}
   else throw new TenantScopeError('Transition ou droit de validation non autorisé. La confirmation exige une autre personne habilitée.')
  }
 }else if(resource==='rule'){
  if(action==='ARCHIVE'){if(!state.permissions.delete)throw new TenantScopeError();values={...before,archived:true}}
  else{const rule=ruleSchema.parse(body.values),code=rule.governorate?(await codesLieu({governorateCode:codeGouvernorat(rule.governorate),gouvernorat:rule.governorate},{tenantId:actor.tenantId,delegation:'aucune'})).governorateCode:null
   values={...rule,governorateCode:code,governorate:code?await nomLieu(null,code)??rule.governorate:'',scopeRevision:actor.matrix?.revision,scopeSignature:JSON.stringify(actor.matrix?.stationScope),archived:false}}
 }else if(create){
  const filters=filtersSchema.parse(body.filters),events=selectEvents(state.events,filters,state.reference.districts).filter(e=>e.verification==='CONFIRMED')
  const title=String(body.title??'').trim();if(title.length<5||title.length>140)throw new TenantScopeError('Titre attendu entre 5 et 140 caractères.')
  values={title,status:'DRAFT',scopeRevision:actor.matrix?.revision,filters,events,generatedAt:new Date().toISOString(),referenceVersion:state.reference.version,author:actor.name,method:'Événements confirmés, enregistrés dans votre espace. Absence de remontée ne signifie pas absence de changement. Aucune perte commerciale déduite.'}
 }else{if(!state.reports.some(r=>r.id===entityId))throw new TenantScopeError();if(action==='FINALIZE'&&before.status==='DRAFT')values={...before,status:'FINAL',finalizedAt:new Date().toISOString()};else if(action==='ARCHIVE'&&before.status==='FINAL')values={...before,status:'ARCHIVED'};else throw new TenantScopeError('Transition de rapport invalide.')}
 return platformDb.$transaction(async tx=>{
  const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
  const required=create?'create':action==='ARCHIVE'&&resource!=='report'?'delete':['CONFIRM','REJECT'].includes(action)?'manage':'update'
  if(access?.revision!==actor.matrix?.revision||!allows(access,'watch',required))throw new TenantScopeError('Les droits ont changé. Actualisez votre session.')
  const current=await tx.tenantMemberAccess.findUnique({where:{userId:actor.id},include:{profile:true}})
  if(!current?.enabled||current.tenantId!==actor.tenantId||current.profile.tenantId!==actor.tenantId)throw new TenantScopeError('Accès tenant révoqué.')
  if(existing){const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId:actor.tenantId!,entityType,entityId,version:body.version},data:{values:json(values),version:{increment:1}}});if(changed.count!==1)return {conflict:true}}
  else await tx.tenantCatalogValue.create({data:{tenantId:actor.tenantId!,entityType,entityId,kind:'PRIVATE',values:json(values)}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType,entityId,action:create?'CREATE':action,before:json(before??{}),after:json(values)}})
  return {ok:true,id:entityId}
 },{timeout:30000})
}
