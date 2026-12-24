import {allows} from '@/lib/tenant/matrix-policy'
import type {SessionUser} from '@/lib/types'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
export type CampaignRole='MANAGER'|'COORDINATOR'|'EXECUTOR'|'REVIEWER'|'VIEWER'
export function missionActor(actor:SessionUser|null):SessionUser&{tenantId:string}{if(!actor?.tenantId||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'missions','read'))throw new TenantScopeError('Une session enseigne habilitée aux missions est requise.');return actor as SessionUser&{tenantId:string}}
export function managesCampaigns(actor:SessionUser){return allows(actor.matrix,'missions','manage')}
/** Managers have tenant-wide pilotage; other users require explicit campaign membership. */
export function campaignVisibility(actor:SessionUser&{tenantId:string}){return {tenantId:actor.tenantId,...(managesCampaigns(actor)?{}:{OR:[{members:{some:{tenantId:actor.tenantId,userId:actor.id,role:{in:['MANAGER','REVIEWER','VIEWER']}}}},{visits:{some:{tenantId:actor.tenantId,status:{not:'CANCELLED'},OR:[{assigneeId:actor.id},{coordinatorId:actor.id}]}}}]})}}
/** Explicit narrowing also applies to users who have read-only access to the module. */
export function visitVisibility(userId:string,role:CampaignRole){return role==='EXECUTOR'?{assigneeId:userId}:role==='COORDINATOR'?{OR:[{coordinatorId:userId},{assigneeId:userId}]}:{}}
export function assertCampaignEdit(actor:SessionUser,role:CampaignRole|null){if(!allows(actor.matrix,'missions','update')||!managesCampaigns(actor)&&role!=='MANAGER')throw new TenantScopeError('Modification réservée au responsable habilité de cette campagne.')}
/** Scope for operational counts and validated observations; never broaden an executor to a whole campaign. */
/** Missions archivées (dont les essais de recette) : conservées, mais hors listes, compteurs et analyses par défaut. */
export const HORS_ARCHIVES={status:{not:'ARCHIVED'}} as const
export function operationalVisitVisibility(actor:SessionUser&{tenantId:string}){return {tenantId:actor.tenantId,status:{not:'CANCELLED'},campaign:HORS_ARCHIVES,...(managesCampaigns(actor)?{}:{OR:[{assigneeId:actor.id},{coordinatorId:actor.id},{campaign:{members:{some:{tenantId:actor.tenantId,userId:actor.id,role:{in:['MANAGER','REVIEWER','VIEWER']}}}}}]})}}
