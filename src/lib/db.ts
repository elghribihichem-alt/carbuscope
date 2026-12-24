import { PrismaClient } from '@prisma/client'
import {LEGACY_TENANT_KEYS,PLATFORM_ONLY_MODELS,SHARED_INTAKE_MODELS,TENANT_REPOSITORY_MODELS,TENANT_PRIVATE_MODELS,PLATFORM_REFERENCE_MODELS} from './tenant/models'
import {createTenantClient} from './tenant/prisma-scope'
import {sansStationsEcartees} from './tenant/stations-ecartees'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }
/** Only platform maintenance and explicit public capabilities may import this client. */
const clientPrisma = globalForPrisma.prisma ?? new PrismaClient({log:['error','warn']})
if(process.env.NODE_ENV!=='production')globalForPrisma.prisma=clientPrisma
/** Toutes les lectures de listes de stations ignorent les stations écartées (voir stations-ecartees.ts). */
export const platformDb = sansStationsEcartees(clientPrisma)

const privateDb=createTenantClient(platformDb, async()=>{
  const {resolveTenantScope}=await import('./tenant/context')
  return resolveTenantScope()
})

const reads=new Set(['findMany','findFirst','findFirstOrThrow','findUnique','findUniqueOrThrow','count','aggregate','groupBy'])
export const db=privateDb.$extends({name:'black-baril-effective-catalogue',query:{
  $allModels:{async $allOperations({model,operation,args,query}){
    if(model==='Review'&&reads.has(operation)){
      const {getSessionUser}=await import('./auth')
      const {allows}=await import('./tenant/matrix-policy')
      const actor=await getSessionUser()
      const current:any=args??{}
      const published={...current.where,moderationHidden:false}
      if(actor?.role==='SUPER_ADMIN')return query({...current,where:published} as any)
      const visible=actor?.tenantId&&allows(actor.matrix,'reviews')?(await (await import('./tenant/reputation')).ownReviewStations(actor)).map(s=>s.id):[]
      const scope={stationId:{in:visible}}
      return query({...current,where:{...published,AND:[...(published.AND?Array.isArray(published.AND)?published.AND:[published.AND]:[]),scope]}} as any)
    }
    const legacyKey=LEGACY_TENANT_KEYS[model]
    const platformOnly=(PLATFORM_ONLY_MODELS as readonly string[]).includes(model)
    const classified=model==='User'||model==='Station'||model==='MediaFace'||legacyKey||platformOnly||[...TENANT_PRIVATE_MODELS,...PLATFORM_REFERENCE_MODELS,...SHARED_INTAKE_MODELS,...TENANT_REPOSITORY_MODELS].includes(model as any)
    if(legacyKey||platformOnly||!classified){
      const {getSessionUser}=await import('./auth')
      const actor=await getSessionUser()
      if(actor?.role==='SUPER_ADMIN')return query(args)
      const {TenantScopeError}=await import('./tenant/prisma-scope')
      if(!classified||platformOnly)throw new TenantScopeError('Donnée réservée à la plateforme ou à intégrer explicitement au périmètre du tenant.')
      const current:any=args??{}
      if(!reads.has(operation)){
        const creating=String(operation)==='create'
        if(model==='AuditEvent'&&creating)return query(args) // explicit server audit writers, including authentication
        if(!actor?.tenantId || ['DemographicAccess','SaasContract','SaasInvoice'].includes(model))throw new TenantScopeError('Modification non autorisée dans votre espace.')
        const value=legacyKey==='userId'?actor.id:actor.brandSlug
        const next:any={...current,where:{...current.where,AND:[...(current.where?.AND?Array.isArray(current.where.AND)?current.where.AND:[current.where.AND]:[]),{[legacyKey]:value}]}}
        if(current.data)next.data={...current.data,[legacyKey]:value}
        if(current.create)next.create={...current.create,[legacyKey]:value}
        if(current.update)next.update={...current.update,[legacyKey]:value}
        if(creating)delete next.where
        return query(next)
      }
      const condition=model==='SaasInvoice'?{contract:{brandSlug:actor?.brandSlug??'__NO_TENANT__'}}:{[legacyKey]:legacyKey==='userId'?actor?.id??'__NO_USER__':actor?.brandSlug??'__NO_TENANT__'}
      return query({...current,where:{...current.where,AND:[...(current.where?.AND?Array.isArray(current.where.AND)?current.where.AND:[current.where.AND]:[]),condition]}} as any)
    }
    if(model==='StationHistory'&&reads.has(operation)){
      const {getSessionUser}=await import('./auth')
      if((await getSessionUser())?.role==='SUPER_ADMIN')return query(args)
      const current:any=args??{}
      return query({...current,where:{...current.where,AND:[...(current.where?.AND?Array.isArray(current.where.AND)?current.where.AND:[current.where.AND]:[]),{source:'Plateforme'}]}} as any)
    }
    if(model==='User'){
      const {getSessionUser}=await import('./auth')
      const actor=await getSessionUser()
      if(!reads.has(operation)){
        if(actor?.role!=='SUPER_ADMIN'){
          const {TenantScopeError}=await import('./tenant/prisma-scope')
          throw new TenantScopeError('Gestion des identités réservée à la plateforme.')
        }
        const next:any={...args}
        if(next.data && 'brandSlug' in next.data){const data={...next.data};const brand=typeof data.brandSlug==='string'?await platformDb.brand.findUnique({where:{slug:data.brandSlug},select:{id:true}}):null;data.tenantId=brand?.id??null;next.data=data}
        return query(next)
      }
      if(actor?.role==='SUPER_ADMIN')return query(args)
      const current:any=args??{}
      return query({...current,where:{...current.where,AND:[...(current.where?.AND?Array.isArray(current.where.AND)?current.where.AND:[current.where.AND]:[]),{tenantId:actor?.tenantId??'__NO_TENANT__'}]}} as any)
    }
    if((PLATFORM_REFERENCE_MODELS as readonly string[]).includes(model)&&!reads.has(operation)){
      const {getSessionUser}=await import('./auth')
      if((await getSessionUser())?.role!=='SUPER_ADMIN'){
        const {TenantScopeError}=await import('./tenant/prisma-scope')
        throw new TenantScopeError('La maintenance du référentiel commun est réservée à BLACK BARIL.')
      }
    }
    const brandCount=model==='Brand'&&Boolean((args as any)?.include?._count?.select?.stations || (args as any)?.select?._count?.select?.stations)
    if(model!=='Station'&&model!=='MediaFace'&&!brandCount)return query(args)
    const {getSessionUser}=await import('./auth')
    const actor=await getSessionUser()
    if(actor?.role==='SUPER_ADMIN')return query(args)
    if(brandCount){
      const result:any=await query(args)
      if(!actor?.tenantId)return result
      const {loadTenantStations}=await import('./tenant/stations')
      const stations=await loadTenantStations(actor)
      const apply=(brand:any)=>brand?{...brand,_count:{...brand._count,stations:stations.filter(station=>station.brandId===brand.id || station.brand?.slug===brand.slug).length}}:brand
      return Array.isArray(result)?result.map(apply):apply(result)
    }
    if(!reads.has(operation)){
      const {TenantScopeError}=await import('./tenant/prisma-scope')
      throw new TenantScopeError('Le socle commun se modifie depuis la plateforme ; utilisez une personnalisation privée du tenant.')
    }
    if(!actor?.tenantId)return query(args)
    const {queryCatalogRows}=await import('./tenant/catalog-query')
    if(model==='Station'){
      const {loadTenantStations}=await import('./tenant/stations')
      return queryCatalogRows(await loadTenantStations(actor),operation,args)
    }
    const {applyMediaValues}=await import('./tenant/media')
    const {socle,SOCLE_FACES}=await import('./tenant/socle-cache')
    const rows=await socle(SOCLE_FACES,()=>platformDb.mediaFace.findMany({include:{panel:{include:{owner:true}}}}))
    return queryCatalogRows(await applyMediaValues(actor,rows),operation,args)
  }},
}})
