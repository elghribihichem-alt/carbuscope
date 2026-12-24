import {Prisma,type PrismaClient,type WatchlistAlert} from '@prisma/client'
import {platformDb} from '@/lib/db'
import {allows,type MatrixAction} from './matrix-policy'
import {resolveMatrixAccess,stationInScope} from './matrix'
import {TenantScopeError} from './prisma-scope'
import type {SessionUser} from '@/lib/types'
import {z} from 'zod'
export const reputationAlertInput=z.object({brandSlug:z.string().max(80),scope:z.string().min(1).max(150),thresholdPoints:z.number().min(0.3).max(2),frequency:z.enum(['IMMEDIATE','DAILY','WEEKLY']),email:z.string().email().max(254)}).strict()
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
async function authorize(tx:Prisma.TransactionClient,actor:SessionUser,scope:string,action:MatrixAction){
 const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
 if(!actor.tenantId||!actor.brandSlug||!access||access.revision!==actor.matrix?.revision||!allows(access,'reviews',action))throw new TenantScopeError('Droits de surveillance des avis insuffisants ou modifiés.')
 if(scope==='ALL'){if(access.stationScope.type!=='ALL')throw new TenantScopeError('Une surveillance de tout le réseau dépasse votre périmètre.');return 'Tout mon réseau autorisé'}
 const base=await tx.station.findFirst({where:{brandId:actor.tenantId,code:scope},select:{id:true,name:true,brandId:true,gouvernorat:true}});if(!base)throw new TenantScopeError('Station hors de votre réseau.')
 const entry=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'STATION',entityId:base.id}}}),values=entry?.values as {name?:string;gouvernorat?:string}|undefined
 if(!stationInScope(access,{brandId:base.brandId,gouvernorat:values?.gouvernorat??base.gouvernorat},actor.tenantId))throw new TenantScopeError('Station hors de votre territoire.')
 return values?.name??base.name
}
export async function mutateReputationAlert(actor:SessionUser,action:'create'|'update'|'delete',body:{id?:string;values?:unknown;active?:boolean}){
 const input=action==='create'?reputationAlertInput.parse(body.values):null
 return platformDb.$transaction(async tx=>{
  const before=action==='create'?null:await tx.watchlistAlert.findFirst({where:{id:body.id,OR:[{tenantId:actor.tenantId??'__NONE__'},{tenantId:null}],brandSlug:actor.brandSlug??'__NONE__'}})
  if(action!=='create'&&!before)return {missing:true} as const
  if(input&&input.brandSlug!==actor.brandSlug)throw new TenantScopeError('Enseigne hors périmètre.')
  const label=await authorize(tx,actor,input?.scope??before!.scope,action)
  let after:WatchlistAlert|null=null
  if(action==='create')after=await tx.watchlistAlert.create({data:{...input!,tenantId:actor.tenantId,stationLabel:label,thresholdPoints:Math.round(input!.thresholdPoints*10)/10,triggerCount:0,lastTriggeredAt:null}})
  else if(action==='update')after=await tx.watchlistAlert.update({where:{id:before!.id},data:{active:body.active!,stationLabel:label,tenantId:actor.tenantId}})
  else await tx.watchlistAlert.delete({where:{id:before!.id}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:'REPUTATION_ALERT',entityId:after?.id??before!.id,action:action.toUpperCase(),before:json(before??{}),after:json(after??{})}})
  return {ok:true,alert:after}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
}
