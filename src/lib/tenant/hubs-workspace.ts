import {randomUUID} from 'node:crypto'
import {Prisma,type PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {siteFields,siteSchema,siteReadSchema,siteInScope,type HubSite,type HubsWorkspace,type SiteInput} from '@/lib/hubs-workspace'
import {allows} from './matrix-policy'
import {resolveMatrixAccess} from './matrix'
import {loadDistricts} from './districts'
import {loadCompetitionReference} from './competition-reference'
import {TenantScopeError} from './prisma-scope'
import {codeGouvStation,nomDelegStation,nomGouvStation} from '@/lib/territoire/station'
export const HUB_SITE_KIND='HUB_SITE_V1'
const seedCodes=new Set(['TMP-TUN-01','TMP-TUN-02','TMP-ARI-01','TMP-SFX-01','TMP-SSE-01','TMP-NAB-01','TMP-BIZ-01','TMP-MNS-01','TMP-GAB-01'])
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
function actorTenant(actor:SessionUser){if(!actor.tenantId||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'hubs'))throw new TenantScopeError('Connectez-vous à un espace enseigne habilité aux hubs.');return actor.tenantId}
export function privateHubSite(row:{entityId:string;values:Prisma.JsonValue;version:number;createdAt:Date;updatedAt:Date}):HubSite{
 const v=row.values as Record<string,unknown>,input=siteReadSchema.parse(Object.fromEntries(Object.keys(siteFields.shape).map(k=>[k,v[k]])))
 return {...input,id:row.entityId,code:'HUB-'+row.entityId.slice(0,8).toUpperCase(),version:row.version,origin:'PRIVATE',dataMode:'WORK',archived:v.archived===true,createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString(),author:typeof v.author==='string'?v.author:''}
}
export async function hubsWorkspace(actor:SessionUser,options?:{context?:boolean}):Promise<HubsWorkspace>{
 const tenantId=actorTenant(actor),contextAvailable=options?.context!==false&&allows(actor.matrix,'stations')
 const [docs,legacy,{districts},reference]=await Promise.all([platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_SITE_KIND},orderBy:{updatedAt:'desc'}}),platformDb.mobilityHub.findMany({where:{tenantId},include:{services:{select:{category:true,status:true}}},orderBy:{code:'asc'}}),loadDistricts(actor),contextAvailable?loadCompetitionReference(actor):null])
 const sites=docs.map(privateHubSite).filter(s=>siteInScope(actor,s.governorate,s.delegation))
 for(const hub of legacy){if(!siteInScope(actor,hub.gouvernorat))continue;const demo=seedCodes.has(hub.code);sites.push({id:'legacy:'+hub.id,code:hub.code,name:hub.name,kind:'EXISTING_HUB',status:'IDENTIFIED',governorate:hub.gouvernorat as SiteInput['governorate'],delegation:'',address:hub.address,lat:hub.lat,lng:hub.lng,services:[...new Set(hub.services.filter(s=>s.status==='ACTIVE').map(s=>s.category).filter((v):v is SiteInput['services'][number]=>Object.hasOwn({DIAGNOSTIC:1,PNEUS:1,VIDANGE:1,LAVAGE:1,RECHARGE:1,ACCESSOIRES:1,AUTRE:1},v)))],surfaceM2:hub.surfaceM2,bays:null,sourceKind:'DOCUMENT',source:demo?'Jeu initial de démonstration · seed-mobility.ts':'Ancien registre · provenance à documenter',observedOn:'',notes:'Donnée historique en lecture seule. Aucun trafic ni chiffre d’affaires repris comme observation réelle.',version:0,origin:'LEGACY',dataMode:demo?'DEMO':'UNDOCUMENTED',archived:hub.status==='CLOSED',createdAt:hub.createdAt.toISOString(),updatedAt:null,author:'',legacyStatus:hub.status})}
 const stations=reference?.stations.map(s=>({id:s.id,code:s.code,name:s.name,brandSlug:s.brandSlug,brandName:s.brandName,governorateCode:codeGouvStation(s),gouvernorat:nomGouvStation(s),delegation:nomDelegStation(s),lat:s.lat,lng:s.lng,services:s.services}))??[]
 return {sites,stations,districts,permissions:{create:allows(actor.matrix,'hubs','create'),update:allows(actor.matrix,'hubs','update'),delete:allows(actor.matrix,'hubs','delete')},ownBrand:actor.brandName??actor.brandSlug??'',contextAvailable,loadedAt:new Date().toISOString()}
}
export async function mutateHubSite(actor:SessionUser,body:{id?:string;requestId?:string;version?:number;action?:string;values?:unknown},create:boolean){
 const tenantId=actorTenant(actor),action=create?'CREATE':body.action??'SAVE',required=create?'create':action==='ARCHIVE'?'delete':'update'
 if(!['CREATE','SAVE','ARCHIVE','RESTORE'].includes(action)||!allows(actor.matrix,'hubs',required))throw new TenantScopeError('Action non autorisée par la Matrice.')
 if(!create&&(!body.id||body.id.startsWith('legacy:')||!Number.isInteger(body.version)))throw new TenantScopeError('Référence de site privé ou version invalide.')
 const input=create||action==='SAVE'?siteSchema.parse(body.values):null
 if(input&&!siteInScope(actor,input.governorate,input.delegation))throw new TenantScopeError('Gouvernorat hors du périmètre autorisé.')
 const entityId=create?body.requestId??randomUUID():body.id!
 return platformDb.$transaction(async tx=>{
  const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
  if(!access||access.revision!==actor.matrix?.revision||!allows(access,'hubs',required)||access.tenantId!==tenantId)throw new TenantScopeError('Vos droits ont changé. Actualisez votre session.')
  const previous=await tx.tenantCatalogValue.findFirst({where:{tenantId,entityType:HUB_SITE_KIND,entityId}})
  if(create&&previous){const v=previous.values as Record<string,unknown>;return v.authorId===actor.id&&JSON.stringify(siteReadSchema.parse(Object.fromEntries(Object.keys(siteFields.shape).map(k=>[k,v[k]]))))===JSON.stringify(input)?{ok:true,id:entityId,replayed:true}:{conflict:true}}
  if(!create&&!previous)return {missing:true}
  const before=previous?privateHubSite(previous):null
  if(before&&!siteInScope({...actor,matrix:access},before.governorate,before.delegation))throw new TenantScopeError('Site hors du périmètre courant.')
  if(previous?.version!==body.version&&!create)return {conflict:true}
  if(before&&action==='SAVE'&&before.archived)throw new TenantScopeError('Restaurez le site avant de le modifier.')
  if(before&&((action==='ARCHIVE'&&before.archived)||(action==='RESTORE'&&!before.archived)))throw new TenantScopeError('État du site incompatible avec cette action.')
  const old=previous?.values as Record<string,unknown>|undefined,values=input?{...input,archived:false,author:old?.author??actor.name,authorId:old?.authorId??actor.id}:{...old,archived:action==='ARCHIVE'}
  if(previous){const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId,entityType:HUB_SITE_KIND,entityId,version:body.version},data:{values:json(values),version:{increment:1}}});if(changed.count!==1)return {conflict:true}}
  else await tx.tenantCatalogValue.create({data:{tenantId,entityType:HUB_SITE_KIND,entityId,kind:'PRIVATE',values:json(values)}})
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType:HUB_SITE_KIND,entityId,action,before:json(old??{}),after:json(values)}})
  return {ok:true,id:entityId}
 },{timeout:30000})
}
