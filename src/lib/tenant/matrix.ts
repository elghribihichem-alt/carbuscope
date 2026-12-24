import type {PrismaClient} from '@prisma/client'
import type {SessionUser} from '@/lib/types'
import {codeGouvernorat} from '@/lib/territoire/gouvernorats'
import {lireTerritoire,dansTerritoire} from '@/lib/territoire/perimetre'
import {ALL_STATIONS,allows,codesPerimetre,perimetreEffectif,type MatrixAccess,type MatrixAction,type MatrixModule} from './matrix-policy'
import {platformModuleKey,readDisabledModules} from "./platform-module-policy"
import {TenantScopeError} from './prisma-scope'

export async function resolveMatrixAccess(client:PrismaClient,actor:Pick<SessionUser,'id'|'tenantId'|'role'>):Promise<MatrixAccess|null>{
  if(!actor.tenantId||actor.role==='SUPER_ADMIN')return null
  const [member,config,policy]=await Promise.all([
    client.tenantMemberAccess.findUnique({where:{userId:actor.id},include:{profile:true}}),
    client.tenantAccessConfig.findUnique({where:{tenantId:actor.tenantId}}),
    client.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:platformModuleKey(actor.tenantId)},select:{values:true}}),
  ])
  // No legacy-role fallback: an unassigned account has no tenant capabilities.
  if(!member||member.tenantId!==actor.tenantId||member.profile.tenantId!==actor.tenantId)return {tenantId:actor.tenantId,profileId:'',profileName:'Accès non affecté',enabled:false,isOwner:false,permissions:{},disabledModules:[],stationScope:ALL_STATIONS,revision:'unassigned'}
  const platformDisabledModules=readDisabledModules(policy?.values)
  return {tenantId:actor.tenantId,profileId:member.profileId,profileName:member.profile.name,enabled:member.enabled,isOwner:member.isOwner,permissions:member.profile.permissions as MatrixAccess['permissions'],disabledModules:[...new Set([...readDisabledModules(config?.disabledModules),...platformDisabledModules])],platformDisabledModules,stationScope:perimetreEffectif(member.profile.stationScope as MatrixAccess['stationScope'],lireTerritoire(member.stationScope)),revision:[member.version,member.profile.version,config?.version??0].join(':')}
}
export async function requireMatrix(actor:SessionUser|null,module:MatrixModule,action:MatrixAction='read'){
  if(!actor)throw new TenantScopeError('Connexion requise.')
  if(actor.role==='SUPER_ADMIN')return
  const {platformDb}=await import('@/lib/db')
  const access=actor.matrix??await resolveMatrixAccess(platformDb,actor)
  if(!allows(access,module,action))throw new TenantScopeError(`La Matrice de votre enseigne ne vous autorise pas cette action (${module} · ${action}).`)
  return access
}
// Comparaison par CODE (lot R4a) : « Béja » et « Beja » ne font plus deux gouvernorats. Le nom n'est lu que pour une
// ligne sans code (instantané ancien).
export function stationInScope(access:MatrixAccess|null|undefined,station:{brandId?:string|null;gouvernorat:string;governorateCode?:string|null;delegationCode?:string|null},tenantId:string|null):boolean{
  if(!access||access.stationScope.type==='ALL')return true
  const scope=access.stationScope
  if((scope.type==='OWN_NETWORK'||scope.reseauSeul)&&station.brandId!==tenantId)return false
  if(scope.type==='OWN_NETWORK')return true
  const code=station.governorateCode??codeGouvernorat(station.gouvernorat)
  return dansTerritoire({codes:codesPerimetre(scope),delegations:scope.delegations??[]},code,station.delegationCode)
}
