import {z} from 'zod'
import {Prisma,type PrismaClient} from '@prisma/client'
import type {SessionUser} from '@/lib/types'
import {MATRIX_MODULES,MATRIX_ACTIONS,ALL_STATIONS} from './matrix-policy'
import {TenantScopeError} from './prisma-scope'
import {codeGouvernorat,NOM_GOUVERNORAT_DEFAUT,CODES_GOUVERNORATS} from '@/lib/territoire/gouvernorats'
import {gouvernoratDeDelegation,horsPlafond} from '@/lib/territoire/perimetre'
import {territoirePerimetre,type StationScope} from './matrix-policy'

const moduleEnum=z.enum(MATRIX_MODULES.map(([id])=>id) as [typeof MATRIX_MODULES[number][0],...typeof MATRIX_MODULES[number][0][]])
const actionEnum=z.enum(MATRIX_ACTIONS)
const permissionSchema=z.partialRecord(moduleEnum,z.array(actionEnum).max(6))
const scopeSchema=z.object({type:z.enum(['ALL','OWN_NETWORK','GOVERNORATS']),gouvernorats:z.array(z.string().trim().min(1).max(80)).max(24).default([]),codes:z.array(z.string().regex(/^TN-\d{2}$/)).max(24).optional()}).strict()
export const matrixMutation=z.discriminatedUnion('operation',[
 z.object({operation:z.literal('profile'),id:z.string().optional(),version:z.number().int().min(1).optional(),name:z.string().trim().min(3).max(80),description:z.string().max(240),permissions:permissionSchema,stationScope:scopeSchema}).strict(),
 z.object({operation:z.literal('member'),userId:z.string(),profileId:z.string(),enabled:z.boolean(),version:z.number().int().min(0),territoire:z.object({codes:z.array(z.string().regex(/^TN-\d{2}$/)).max(24),delegations:z.array(z.string().regex(/^DIS-\d{2}-TN-\d{2}-DE-\d+$/)).max(300)}).strict().nullable().optional()}).strict(),
 z.object({operation:z.literal('modules'),disabledModules:z.array(moduleEnum).max(MATRIX_MODULES.length),version:z.number().int().min(1)}).strict(),
 z.object({operation:z.literal('deleteProfile'),id:z.string(),version:z.number().int().min(1)}).strict(),
])
export class MatrixConflict extends Error{}
// Exported service accepts an explicit client/actor for isolated integration tests.
// The HTTP caller must require matrix.manage from the signed session first.
export async function mutateMatrix(client:PrismaClient,actor:SessionUser,input:unknown){
 if(!actor.tenantId)throw new TenantScopeError('Une enseigne explicite est requise.')
 const data=matrixMutation.parse(input), tenantId=actor.tenantId
 return client.$transaction(async tx=>{
  // Recheck inside the transaction; never trust a stale client-side capability.
  const {resolveMatrixAccess}=await import('./matrix')
  const {allows}=await import('./matrix-policy')
  if(!allows(await resolveMatrixAccess(tx as unknown as PrismaClient,actor),'matrix','manage'))throw new TenantScopeError('Administration de la Matrice refusée.')
  let before:unknown={},after:unknown={},entityId='',entityType='MATRIX_PROFILE'
  if(data.operation==='profile'){
   for(const actions of Object.values(data.permissions))if(actions?.length&&!actions.includes('read'))throw new TenantScopeError('Tout droit exige la consultation du module.')
   if(data.stationScope.type==='GOVERNORATS'){
    // Référentiel territorial (R4a) : codes envoyés par l'écran, ou noms reconnus ; le périmètre est stocké en codes.
    const saisis=data.stationScope.codes?.length?data.stationScope.codes:data.stationScope.gouvernorats
    if(!saisis.length)throw new TenantScopeError('Sélectionnez au moins un gouvernorat.')
    const codes=saisis.map(codeGouvernorat)
    if(codes.some(c=>!c))throw new TenantScopeError('Gouvernorat inconnu.')
    const uniques=[...new Set(codes as string[])].sort()
    data.stationScope={type:'GOVERNORATS',codes:uniques,gouvernorats:uniques.map(c=>NOM_GOUVERNORAT_DEFAUT.get(c)!)}
   }
   const values={name:data.name,description:data.description,permissions:data.permissions as Prisma.InputJsonValue,stationScope:(data.stationScope.type==='ALL'?ALL_STATIONS:data.stationScope.type==='OWN_NETWORK'?{type:'OWN_NETWORK',gouvernorats:[]}:data.stationScope) as Prisma.InputJsonValue}
   if(data.id){
    const old=await tx.tenantAccessProfile.findFirst({where:{id:data.id,tenantId}})
    if(!old||old.isProtected)throw new TenantScopeError('Profil absent ou protégé.')
    before=old
    const changed=await tx.tenantAccessProfile.updateMany({where:{id:data.id,tenantId,version:data.version??-1},data:{...values,version:{increment:1}}})
    if(!changed.count)throw new MatrixConflict('Ce profil a changé. Rechargez la Matrice.')
    entityId=data.id
   }else{entityId=(await tx.tenantAccessProfile.create({data:{tenantId,...values}})).id}
   after=values
  }else if(data.operation==='member'){
   entityType='MATRIX_MEMBER';entityId=data.userId
   const [user,profile,old]=await Promise.all([tx.user.findFirst({where:{id:data.userId,tenantId,role:{not:'SUPER_ADMIN'}}}),tx.tenantAccessProfile.findFirst({where:{id:data.profileId,tenantId}}),tx.tenantMemberAccess.findUnique({where:{userId:data.userId}})])
   if(!user||!profile||old&&old.tenantId!==tenantId)throw new TenantScopeError('Utilisateur ou profil hors de votre enseigne.')
   if(old?.isOwner)throw new TenantScopeError('Le compte garant conserve son profil et son accès à la Matrice.')
   if(data.userId===actor.id)throw new TenantScopeError('Modifiez votre propre affectation depuis un autre administrateur pour conserver votre accès.')
   before=old??{}
   // Périmètre propre (19/12/2026) : à l'intérieur de celui du profil, jamais au-delà ; null = celui du profil.
   let territoire:{codes:string[];delegations:string[]}|null|undefined=data.territoire
   if(territoire){
    const {referentielTerritorial}=await import('@/lib/territoire/referentiel')
    const ref=await referentielTerritorial()
    const codes=[...new Set(territoire.codes)].filter(c=>CODES_GOUVERNORATS.includes(c)).sort()
    const delegations=[...new Set(territoire.delegations)].filter(d=>!codes.includes(gouvernoratDeDelegation(d)??'')).sort()
    if(codes.length!==new Set(territoire.codes).size||delegations.some(d=>ref.parCode.get(d)?.niveau!=='DELEGATION'))throw new TenantScopeError('Lieu inconnu du référentiel dans le périmètre.')
    if(!codes.length&&!delegations.length)throw new TenantScopeError('Choisissez au moins un gouvernorat ou une délégation, ou gardez le périmètre du profil.')
    const hors=horsPlafond(territoirePerimetre(profile.stationScope as StationScope),{codes,delegations})
    if(hors.length)throw new TenantScopeError(`Le périmètre dépasse celui du profil « ${profile.name} » : ${hors.map(c=>ref.parCode.get(c)?.nomDefaut??NOM_GOUVERNORAT_DEFAUT.get(c)??c).join(', ')}.`)
    territoire={codes,delegations}
   }
   const perimetre=territoire===undefined?{}:{stationScope:territoire===null?Prisma.JsonNull:territoire}
   if(old){const changed=await tx.tenantMemberAccess.updateMany({where:{userId:data.userId,tenantId,version:data.version},data:{profileId:data.profileId,enabled:data.enabled,...perimetre,version:{increment:1}}});if(!changed.count)throw new MatrixConflict('Cette affectation a changé. Rechargez la Matrice.')}
   else {if(data.version!==0)throw new MatrixConflict('Affectation inexistante. Rechargez.');await tx.tenantMemberAccess.create({data:{tenantId,userId:data.userId,profileId:data.profileId,enabled:data.enabled,...perimetre}})}
   after={profileId:data.profileId,enabled:data.enabled,...(territoire!==undefined?{perimetre:territoire}:{})}
  }else if(data.operation==='modules'){
   entityType='MATRIX_MODULES';entityId=tenantId
   if(data.disabledModules.includes('matrix'))throw new TenantScopeError('La Matrice doit rester accessible à son administrateur garant.')
   before=await tx.tenantAccessConfig.findUnique({where:{tenantId}})??{}
   const changed=await tx.tenantAccessConfig.updateMany({where:{tenantId,version:data.version},data:{disabledModules:[...new Set(data.disabledModules)],version:{increment:1}}})
   if(!changed.count)throw new MatrixConflict('Les modules ont changé. Rechargez la Matrice.')
   after={disabledModules:data.disabledModules}
  }else{
   entityId=data.id
   const old=await tx.tenantAccessProfile.findFirst({where:{id:data.id,tenantId}})
   if(!old||old.isProtected)throw new TenantScopeError('Profil absent ou protégé.')
   if(await tx.tenantMemberAccess.count({where:{tenantId,profileId:data.id}}))throw new TenantScopeError('Réaffectez les utilisateurs de ce profil avant de le supprimer.')
   const changed=await tx.tenantAccessProfile.deleteMany({where:{id:data.id,tenantId,version:data.version}})
   if(!changed.count)throw new MatrixConflict('Le profil a changé. Rechargez.')
   before=old
  }
  await tx.tenantDataAudit.create({data:{tenantId,actorId:actor.id,actorName:actor.name,entityType,entityId,action:data.operation==='deleteProfile'?'DELETE':data.operation==='profile'&&!data.id?'CREATE':'UPDATE',before:JSON.parse(JSON.stringify(before)),after:JSON.parse(JSON.stringify(after))}})
  return {ok:true}
 },{timeout:30000})
}
