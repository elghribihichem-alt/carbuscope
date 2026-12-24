import {Prisma,type PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {siteInScope,type HubSite} from '@/lib/hubs-workspace'
import {studyInput,scopeCovers,memberCovers,candidateEligible,editableStudy,studyAction,finalizationIssues,STUDY_STATES,STUDY_METHOD,PROGRAMME_SNAPSHOT,type StoredStudy,type HubStudy,type StudyInput,type StudyMember,type StudyWorkspace,type StudyState} from '@/lib/hub-studies'
import {allows,type MatrixPermissions,type StationScope} from './matrix-policy'
import {resolveMatrixAccess} from './matrix'
import {hubsWorkspace,privateHubSite,HUB_SITE_KIND} from './hubs-workspace'
import {loadDistricts} from './districts'
import {EVIDENCE_METHOD} from '@/lib/hub-territorial-evidence'
import {privateHubProvider,HUB_PROVIDER_KIND} from './hub-providers'
import type {HubProvider} from '@/lib/hub-providers'
import {TenantScopeError} from './prisma-scope'
export const HUB_STUDY_KIND='HUB_STUDY_V1'
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
type Row={entityId:string;values:Prisma.JsonValue;version:number;createdAt:Date;updatedAt:Date}
export type StudyMutation={id?:string;version?:number;requestId?:string;action?:string;reason?:string;values?:unknown}
function requireActor(actor:SessionUser){if(!actor.tenantId||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'hubs'))throw new TenantScopeError('Un espace enseigne habilité est requis.');return actor.tenantId}
function decode(row:Row):HubStudy{const stored=row.values as unknown as StoredStudy;if(!stored||!Object.hasOwn(STUDY_STATES,stored.status))throw new TenantScopeError('Format de dossier non reconnu.');return {...stored,input:studyInput.parse(stored.input),id:row.entityId,code:'ETU-'+row.entityId.slice(0,8).toUpperCase(),version:row.version,createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString(),candidates:[],history:[]}}
function visible(actor:SessionUser,study:HubStudy,sites:HubSite[],providers:HubProvider[]){return scopeCovers(actor,study.input.governorates)&&(!study.snapshot?.providers||study.snapshot.providers.every(p=>siteInScope(actor,p.governorate,p.delegation)))&&study.input.providerIds.every(id=>{const current=providers.find(p=>p.id===id);return !current||siteInScope(actor,current.governorate,current.delegation)})&&(!study.snapshot||study.snapshot.sites.every(s=>siteInScope(actor,s.governorate,s.delegation)))&&study.input.candidateIds.every(id=>{const current=sites.find(s=>s.id===id);return !current||siteInScope(actor,current.governorate,current.delegation)})}
async function members(client:Prisma.TransactionClient,tenantId:string):Promise<StudyMember[]>{const rows=await client.tenantMemberAccess.findMany({where:{tenantId,enabled:true,user:{active:true,tenantId}},include:{user:{select:{id:true,name:true}},profile:true}});return rows.filter(row=>{const p=row.profile.permissions as MatrixPermissions;return row.profile.tenantId===tenantId&&p.hubs?.includes('read')&&(p.hubs.includes('update')||p.hubs.includes('manage'))}).map(row=>({id:row.user.id,name:row.user.name,governorates:(row.profile.stationScope as StationScope).type==='GOVERNORATS'?(row.profile.stationScope as StationScope).gouvernorats:null})).sort((a,b)=>a.name.localeCompare(b.name,'fr'))}
async function allSites(client:Prisma.TransactionClient,tenantId:string,ids?:string[]){return (await client.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_SITE_KIND,...(ids?{entityId:{in:ids}}:{})}})).map(privateHubSite)}
async function allProviders(client:Prisma.TransactionClient,tenantId:string,ids?:string[]){return (await client.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_PROVIDER_KIND,...(ids?{entityId:{in:ids}}:{})}})).map(privateHubProvider)}
function validateProviders(input:StudyInput,providers:HubProvider[]){for(const id of input.providerIds){const p=providers.find(p=>p.id===id);if(!p||p.archived||!input.governorates.includes(p.governorate))throw new TenantScopeError('Un intervenant est indisponible, archivé ou hors du territoire de l’étude. Corrigez la sélection.')}}
function validatePeople(input:StudyInput,people:StudyMember[]){for(const id of [input.ownerId,...input.checks.map(c=>c.ownerId)]){const member=people.find(m=>m.id===id);if(!member||!memberCovers(member,input.governorates))throw new TenantScopeError('Un responsable est indisponible ou ne peut pas consulter tout le territoire de l’étude.')}}
function validateSites(input:StudyInput,sites:HubSite[]){for(const id of input.candidateIds){const site=sites.find(s=>s.id===id);if(!site||!candidateEligible(site))throw new TenantScopeError('Un candidat est indisponible, archivé ou issu d’une démonstration. Corrigez la sélection.');if(!input.governorates.includes(site.governorate))throw new TenantScopeError('Un candidat se situe hors des gouvernorats retenus.')}}
export async function studyWorkspace(actor:SessionUser):Promise<StudyWorkspace>{const tenantId=requireActor(actor),[context,docs,people,rawSites,providers]=await Promise.all([hubsWorkspace(actor,{context:false}),platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_STUDY_KIND},orderBy:{updatedAt:'desc'}}),members(platformDb,tenantId),allSites(platformDb,tenantId),allProviders(platformDb,tenantId)]);return {studies:docs.map(decode).filter(s=>visible(actor,s,rawSites,providers)).map(s=>({id:s.id,code:s.code,title:s.input.title,status:s.status,revision:s.revision,ownerId:s.input.ownerId,governorates:s.input.governorates,candidates:s.input.candidateIds.length,updatedAt:s.updatedAt,version:s.version})),sites:context.sites.filter(candidateEligible),providers:providers.filter(p=>!p.archived&&siteInScope(actor,p.governorate,p.delegation)),districts:context.districts,members:people,ownBrand:context.ownBrand,permissions:{create:allows(actor.matrix,'hubs','create'),update:allows(actor.matrix,'hubs','update'),manage:allows(actor.matrix,'hubs','manage'),delete:allows(actor.matrix,'hubs','delete')}}}
export async function readStudy(actor:SessionUser,id:string):Promise<HubStudy|null>{const tenantId=requireActor(actor),row=await platformDb.tenantCatalogValue.findFirst({where:{tenantId,entityType:HUB_STUDY_KIND,entityId:id}});if(!row)return null;const study=decode(row),sites=await allSites(platformDb,tenantId,study.input.candidateIds),providers=await allProviders(platformDb,tenantId,study.input.providerIds);if(!visible(actor,study,sites,providers))return null;const audit=await platformDb.tenantDataAudit.findMany({where:{tenantId,entityType:HUB_STUDY_KIND,entityId:id},select:{action:true,actorName:true,createdAt:true},orderBy:{createdAt:'desc'},take:30});return {...study,candidates:study.snapshot?.sites??sites,providers:study.snapshot?.providers??providers,history:audit.map(a=>({...a,createdAt:a.createdAt.toISOString()}))}}
export async function mutateStudy(actor:SessionUser,body:StudyMutation,create:boolean){
 const tenantId=requireActor(actor),action=create?'CREATE':body.action??'',required=create||action==='REVISION'?'create':action==='FINALIZE'||action==='REQUEST_CHANGES'?'manage':action==='ARCHIVE'?'delete':'update'
 if(!['CREATE','SAVE','BEGIN','SUBMIT','REQUEST_CHANGES','FINALIZE','ARCHIVE','RESTORE','REVISION'].includes(action)||!allows(actor.matrix,'hubs',required))throw new TenantScopeError('Action non autorisée par la Matrice.')
 const input=create||action==='SAVE'?studyInput.parse(body.values):null
 if(input&&!scopeCovers(actor,input.governorates))throw new TenantScopeError('Le territoire dépasse votre périmètre autorisé.')
 if((create||action==='REVISION')&&!body.requestId)throw new TenantScopeError('Identifiant de requête requis.')
 try{return await platformDb.$transaction(async tx=>{
  const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
  if(!access||access.revision!==actor.matrix?.revision||access.tenantId!==tenantId||!allows(access,'hubs',required))throw new TenantScopeError('Vos droits ont changé. Actualisez la session.')
  const currentActor={...actor,matrix:access},id=create?body.requestId!:body.id!,row=await tx.tenantCatalogValue.findFirst({where:{tenantId,entityType:HUB_STUDY_KIND,entityId:id}})
  if(create&&row){const existing=decode(row);if(!visible(currentActor,existing,await allSites(tx,tenantId,existing.input.candidateIds),await allProviders(tx,tenantId,existing.input.providerIds)))return {missing:true};return existing.authorId===actor.id&&JSON.stringify(existing.input)===JSON.stringify(input)?{ok:true,id,replayed:true}:{conflict:true}}
  if(!create&&!row)return {missing:true}
  const before=row?decode(row):null,oldSites=before?await allSites(tx,tenantId,before.input.candidateIds):[],oldProviders=before?await allProviders(tx,tenantId,before.input.providerIds):[]
  if(before&&!visible(currentActor,before,oldSites,oldProviders))return {missing:true}
  if(row&&row.version!==body.version)return {conflict:true}
  let next:StoredStudy,targetId=id
  if(create){const parsed=input!;validateProviders(parsed,await allProviders(tx,tenantId,parsed.providerIds));validatePeople(parsed,await members(tx,tenantId));validateSites(parsed,await allSites(tx,tenantId,parsed.candidateIds));next={input:parsed,status:'DRAFT',rootId:id,parentId:null,revision:1,authorId:actor.id,author:actor.name,reviewNote:'',archivedFrom:null,finalizedAt:null,snapshot:null}}
  else if(action==='SAVE'){
   if(!editableStudy(before!.status))throw new TenantScopeError('Ce dossier est en lecture seule. Demandez un complément ou créez une révision.')
   validateProviders(input!,await allProviders(tx,tenantId,input!.providerIds));validatePeople(input!,await members(tx,tenantId));validateSites(input!,await allSites(tx,tenantId,input!.candidateIds));next={...before!,input:input!}
  }else if(action==='REVISION'){
   if(!before!.snapshot||!['FINAL','ARCHIVED'].includes(before!.status))throw new TenantScopeError('Une révision exige une étude déjà finalisée.')
   targetId=body.requestId!;const replay=await tx.tenantCatalogValue.findFirst({where:{tenantId,entityType:HUB_STUDY_KIND,entityId:targetId}})
   if(replay){const existing=decode(replay);return existing.parentId===before!.id&&existing.authorId===actor.id?{ok:true,id:targetId,replayed:true}:{conflict:true}}
   const family=await tx.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_STUDY_KIND,values:{path:['rootId'],equals:before!.rootId}}})
   if(family.some(r=>decode(r).revision>before!.revision))throw new TenantScopeError('Une révision plus récente existe déjà. Reprenez le dernier dossier.')
   next={input:structuredClone(before!.input),status:'DRAFT',rootId:before!.rootId,parentId:before!.id,revision:before!.revision+1,authorId:actor.id,author:actor.name,reviewNote:'',archivedFrom:null,finalizedAt:null,snapshot:null}
  }else if(action==='RESTORE'){
   if(before!.status!=='ARCHIVED'||!before!.archivedFrom)throw new TenantScopeError('Ce dossier ne peut pas être restauré.')
   next={...before!,status:before!.archivedFrom,archivedFrom:null}
  }else{
   const status=studyAction(before!.status,action);if(!status)throw new TenantScopeError('Transition incompatible avec l’état du dossier.')
   next={...before!,status}
   if(action==='BEGIN'||action==='SUBMIT'||action==='FINALIZE'){validateProviders(before!.input,oldProviders);validatePeople(before!.input,await members(tx,tenantId));validateSites(before!.input,oldSites)}
   if(action==='SUBMIT'&&!before!.input.candidateIds.length)throw new TenantScopeError('Ajoutez au moins un candidat avant de soumettre le dossier.')
   if(action==='REQUEST_CHANGES'){const reason=String(body.reason??'').trim();if(reason.length<10||reason.length>500)throw new TenantScopeError('Décrivez le complément attendu en dix à cinq cents caractères.');next.reviewNote=reason}
   if(action==='FINALIZE'){
    const issues=finalizationIssues(before!.input);if(issues.length)throw new TenantScopeError(issues.join(' '))
    const now=new Date().toISOString(),{districts}=await loadDistricts(currentActor)
    const participantIds=new Set([before!.input.ownerId,...before!.input.checks.map(c=>c.ownerId)])
    next.finalizedAt=now;next.snapshot={capturedAt:now,sites:oldSites,providers:oldProviders,members:(await members(tx,tenantId)).filter(member=>participantIds.has(member.id)),programme:[...PROGRAMME_SNAPSHOT],method:STUDY_METHOD,evidenceMethod:EVIDENCE_METHOD,districts,limitations:'Dossier de cadrage, références territoriales et décisions humaines. Les références conservent leur source, période, territoire et nature ; les compteurs documentaires ne sont pas une mesure de fiabilité. Aucune somme ni répartition des valeurs entre secteurs. Pour la notation : Aucun score territorial automatique, parc ventilé, densité ou rentabilité calculée dans cette version. Les données manquantes et les réserves restent explicites.'}
   }
   if(action==='ARCHIVE')next.archivedFrom=before!.status
  }
  // Only the document contract is stored, never response-only identifiers or history.
  const stored:StoredStudy={input:next.input,status:next.status,rootId:next.rootId,parentId:next.parentId,revision:next.revision,authorId:next.authorId,author:next.author,reviewNote:next.reviewNote,archivedFrom:next.archivedFrom,finalizedAt:next.finalizedAt,snapshot:next.snapshot}
  if(row&&action!=='REVISION'){const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId,entityType:HUB_STUDY_KIND,entityId:id,version:body.version},data:{values:json(stored),version:{increment:1}}});if(changed.count!==1)return {conflict:true}}
  else await tx.tenantCatalogValue.create({data:{tenantId,entityType:HUB_STUDY_KIND,entityId:targetId,kind:'PRIVATE',values:json(stored)}})
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType:HUB_STUDY_KIND,entityId:targetId,action,before:json(row?.values??{}),after:json(stored)}})
  return {ok:true,id:targetId}
 },{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(error){if(error&&typeof error==='object'&&'code' in error&&(error.code==='P2034'||error.code==='P2002'))return {conflict:true};throw error}
}
