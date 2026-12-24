import {ownCriterionEvidence} from '@/lib/intelligence-comparison'
import {serializeStation} from '@/lib/serialize'
import {Prisma,type PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {loadTenantStations} from './stations'
import {loadDistricts} from './districts'
import {allows} from './matrix-policy'
import {resolveMatrixAccess,stationInScope} from './matrix'
import {TenantScopeError} from './prisma-scope'
import {reviewFilter} from './review-query'
import {filterIntelligenceStations,reviewPeriod,reputationCohort,stationDeBase,type IntelligenceFilters,type BasicStation} from '@/lib/intelligence'
import {NETWORK_BRANDS} from '@/lib/competition'

export async function reputationReference(actor:SessionUser){const [rows,{districts}]=await Promise.all([loadTenantStations(actor),loadDistricts(actor)]);return {rows:rows.filter(s=>s.brand&&Object.hasOwn(NETWORK_BRANDS,s.brand.slug)),districts}}
export async function ownReviewStations(actor:SessionUser){if(actor.role==='SUPER_ADMIN')return (await loadTenantStations(actor));if(!actor.tenantId||!allows(actor.matrix,'reviews'))return [];return (await loadTenantStations(actor)).filter(s=>s.brandId===actor.tenantId)}
export async function authorizedReviewFilter(params:URLSearchParams,actor:SessionUser):Promise<Prisma.ReviewWhereInput>{
 const [rows,{districts}]=await Promise.all([ownReviewStations(actor),loadDistricts(actor)])
 const governorate=params.get('gouvernorat')??'all',district=params.get('district')??'all',key=params.get('delegationKey')??'all'
 const selected=filterIntelligenceStations(rows,{from:'2020-01-01',to:'2100-01-01',governorate,district,delegationKey:key},districts)
 const legacy=new URLSearchParams(params);legacy.delete('gouvernorat');legacy.delete('q')
 const where:Prisma.ReviewWhereInput={moderationHidden:false,AND:[reviewFilter(legacy,actor),{stationId:{in:selected.map(s=>s.id)}}]}
 const search=params.get('q')?.trim();if(search){if(search.length>120)throw Error('Recherche trop longue.');(where.AND as Prisma.ReviewWhereInput[]).push({OR:[{author:{contains:search}},{comment:{contains:search}},{stationId:{in:selected.filter(s=>[s.name,s.code].join(' ').toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr'))).map(s=>s.id)}}]})}
 return where
}
export const basicStation=(s:Awaited<ReturnType<typeof loadTenantStations>>[number]):BasicStation=>stationDeBase(serializeStation(s))
export async function reputationWorkspace(actor:SessionUser,filters:IntelligenceFilters){
 if(!actor.tenantId||!actor.brandSlug||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'reviews'))throw new TenantScopeError('Espace enseigne et accès Avis requis.')
 const {rows,districts}=await reputationReference(actor),selected=filterIntelligenceStations(rows,filters,districts),byId=new Map(selected.map(s=>[s.id,s]))
 // Minimal projection: competitor authors, comments and station details are never fetched.
 const reviews=await platformDb.review.findMany({where:{moderationHidden:false,stationId:{in:selected.map(s=>s.id)},createdAt:reviewPeriod(filters.from,filters.to)},select:{id:true,stationId:true,rating:true,criteria:true,createdAt:true,repliedAt:true},take:100001})
 if(reviews.length>100000)throw new TenantScopeError('Périmètre trop large pour cette analyse : réduisez la période.')
 const cohort=reputationCohort(reviews.map(r=>({...r,brandSlug:byId.get(r.stationId)!.brand!.slug,hasReply:r.repliedAt!==null})),actor.brandSlug,filters.from,filters.to,actor.matrix?.stationScope.type==='OWN_NETWORK')
 const own=selected.filter(s=>s.brandId===actor.tenantId),ownIds=new Set(own.map(s=>s.id))
 return {cohort,criterionEvidence:ownCriterionEvidence(reviews.filter(r=>ownIds.has(r.stationId))),stations:rows.filter(s=>s.brandId===actor.tenantId).map(basicStation),districts,perStation:own.map(s=>({stationId:s.id,...reputationCohort(reviews.filter(r=>r.stationId===s.id).map(r=>({...r,brandSlug:actor.brandSlug!,hasReply:r.repliedAt!==null})),actor.brandSlug!,filters.from,filters.to).own})),pending:reviews.filter(r=>ownIds.has(r.stationId)&&!r.repliedAt).length,critical:reviews.filter(r=>ownIds.has(r.stationId)&&!r.repliedAt&&r.rating<=2).length,scopeLabel:actor.matrix?.stationScope.type==='ALL'?'Périmètre autorisé de votre enseigne':'Périmètre limité par votre Matrice',filters}
}
export async function scopedReply(tx:Prisma.TransactionClient,actor:SessionUser,id:string,action:'create'|'update'|'delete'){
 if(actor.role==='SUPER_ADMIN')return tx.review.findUnique({where:{id,moderationHidden:false},include:{station:{select:{id:true,brandId:true,gouvernorat:true}}}})
 const access=await resolveMatrixAccess(tx as unknown as PrismaClient,actor)
 if(!actor.tenantId||access?.revision!==actor.matrix?.revision||!allows(access,'reviews'))throw new TenantScopeError('Vos droits ont changé ou ne permettent pas cette réponse.')
 const review=await tx.review.findFirst({where:{id,moderationHidden:false,station:{brandId:actor.tenantId}},include:{station:{select:{id:true,brandId:true,gouvernorat:true}}}})
 if(!review)return null
 if(!allows(access,'reviews',action==='delete'?'delete':review.replyText?'update':'create'))throw new TenantScopeError('Droit de réponse non autorisé.')
 const override=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'STATION',entityId:review.stationId}}})
 const values=override?.values as {gouvernorat?:unknown}|undefined,governorate=typeof values?.gouvernorat==='string'?values.gouvernorat:review.station.gouvernorat
 if(!stationInScope(access,{brandId:review.station.brandId,gouvernorat:governorate},actor.tenantId))return null
 return review
}
export async function reputationAlertAllowed(actor:SessionUser,scope:string){if(actor.role==='SUPER_ADMIN')return true;if(!actor.tenantId||!allows(actor.matrix,'reviews'))return false;if(scope==='ALL')return actor.matrix?.stationScope.type==='ALL';return (await ownReviewStations(actor)).some(s=>s.code===scope)}
