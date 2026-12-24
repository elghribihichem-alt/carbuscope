import {Prisma,type PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {providerInput,type HubProvider,type ProviderWorkspace} from '@/lib/hub-providers'
import {gouvernoratsAutorises,siteInScope} from '@/lib/hubs-workspace'
import {allows} from './matrix-policy'
import {resolveMatrixAccess} from './matrix'
import {TenantScopeError} from './prisma-scope'
export const HUB_PROVIDER_KIND='HUB_PROVIDER_V1'
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
type Row={entityId:string;values:Prisma.JsonValue;version:number;createdAt:Date;updatedAt:Date}
export function privateHubProvider(row:Row):HubProvider{const stored=row.values as unknown as {input:unknown;archived:boolean;author:string};return {...providerInput.parse(stored.input),id:row.entityId,code:'INT-'+row.entityId.slice(0,8).toUpperCase(),version:row.version,archived:stored.archived,author:stored.author,createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString()}}
function tenant(actor:SessionUser){if(!actor.tenantId||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'hubs'))throw new TenantScopeError('Un espace enseigne habilité est requis.');return actor.tenantId}
export async function providerWorkspace(actor:SessionUser):Promise<ProviderWorkspace>{const tenantId=tenant(actor),records=await platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:HUB_PROVIDER_KIND},orderBy:{updatedAt:'desc'}});return {providers:records.map(privateHubProvider).filter(p=>siteInScope(actor,p.governorate,p.delegation)),governorates:gouvernoratsAutorises(actor),permissions:{create:allows(actor.matrix,'hubs','create'),update:allows(actor.matrix,'hubs','update'),delete:allows(actor.matrix,'hubs','delete')}}}
export async function mutateProvider(actor:SessionUser,body:{requestId?:string;id?:string;version?:number;action?:'SAVE'|'ARCHIVE'|'RESTORE';values?:unknown},create:boolean){
 const tenantId=tenant(actor),action=create?'CREATE':body.action!,permission=create?'create':action==='ARCHIVE'?'delete':'update',input=create||action==='SAVE'?providerInput.parse(body.values):null
 if(!['CREATE','SAVE','ARCHIVE','RESTORE'].includes(action))throw new TenantScopeError('Action d’intervenant invalide.')
 if(!allows(actor.matrix,'hubs',permission))throw new TenantScopeError('Action non autorisée par la Matrice.')
 if(input&&!siteInScope(actor,input.governorate,input.delegation))throw new TenantScopeError('Le territoire dépasse votre périmètre.')
 try{return await platformDb.$transaction(async tx=>{
  const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor);if(!access||access.tenantId!==tenantId||access.revision!==actor.matrix?.revision||!allows(access,'hubs',permission))throw new TenantScopeError('Vos droits ont changé. Actualisez la session.')
  const current={...actor,matrix:access},id=create?body.requestId!:body.id!,row=await tx.tenantCatalogValue.findFirst({where:{tenantId,entityType:HUB_PROVIDER_KIND,entityId:id}}),before=row?privateHubProvider(row):null
  if(before&&!siteInScope(current,before.governorate,before.delegation))return {missing:true}
  if(create&&row){const stored=row.values as unknown as {input:unknown;authorId:string};return stored.authorId===actor.id&&JSON.stringify(providerInput.parse(stored.input))===JSON.stringify(input)?{ok:true,id,replayed:true}:{conflict:true}}
  if(!create&&!row)return {missing:true}
  if(row&&row.version!==body.version)return {conflict:true}
  if(input&&!siteInScope(current,input.governorate,input.delegation))throw new TenantScopeError('Le nouveau territoire est hors périmètre.')
  if(action==='SAVE'&&before?.archived)throw new TenantScopeError('Restaurez cette fiche avant de la modifier.')
  if(action==='ARCHIVE'&&before?.archived||action==='RESTORE'&&!before?.archived)throw new TenantScopeError('État incompatible avec cette action.')
  const previous=row?.values as unknown as {input:unknown;author:string;authorId:string}|undefined
  const stored={input:input??previous!.input,archived:action==='ARCHIVE',author:previous?.author??actor.name,authorId:previous?.authorId??actor.id}
  if(row){const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId,entityType:HUB_PROVIDER_KIND,entityId:id,version:body.version},data:{values:json(stored),version:{increment:1}}});if(changed.count!==1)return {conflict:true}}else await tx.tenantCatalogValue.create({data:{tenantId,entityType:HUB_PROVIDER_KIND,entityId:id,kind:'PRIVATE',values:json(stored)}})
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType:HUB_PROVIDER_KIND,entityId:id,action:'PROVIDER_'+action,before:json(row?.values??{}),after:json(stored)}})
  return {ok:true,id}
 },{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(error){if(error&&typeof error==='object'&&'code'in error&&(error.code==='P2034'||error.code==='P2002'))return {conflict:true};throw error}
}
