import {z} from 'zod'
import {platformDb} from '@/lib/db'
import {allows,territoirePerimetre} from '@/lib/tenant/matrix-policy'
import {dansTerritoire} from '@/lib/territoire/perimetre'
import {reconnaisseurLieux} from '@/lib/territoire/referentiel'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {buildFacesList,resolveFaceAccess,type MediaCtx} from './permissions'
import {toUrbanSupports,type UrbanSupport} from './urban-park'
const face=z.object({id:z.string(),code:z.string(),access:z.literal('FULL'),orientation:z.string().nullable(),direction:z.string().nullable(),address:z.string(),widthM:z.number().positive(),heightM:z.number().positive(),surfaceM2:z.number().nonnegative(),declaredSurfaceM2:z.number().nonnegative().nullable(),sourceSurfaceM2:z.number().nonnegative(),passagesPerDay:z.number().int().nonnegative().nullable(),passagesSource:z.literal('DECLARATIF_REGIE').nullable(),lighting:z.string().nullable(),category:z.string().nullable()})
const reference=z.object({id:z.string(),code:z.string(),name:z.string(),type:z.string(),format:z.string(),widthM:z.number().positive().nullable(),heightM:z.number().positive().nullable(),governorat:z.string(),delegation:z.string(),city:z.string(),owner:z.string(),address:z.string(),lat:z.number().min(30.1).max(37.7),lng:z.number().min(7.4).max(11.95),position:z.literal('RECORDED'),source:z.object({kind:z.literal('FIELD'),label:z.string(),date:z.string().nullable(),receivedOn:z.string(),notes:z.string(),files:z.array(z.object({name:z.string(),sha256:z.string()}))}),faces:z.array(face).min(1)})
/** Le relevé garde l'écriture livrée ; ses codes sont retrouvés par le référentiel, délégation cherchée dans son gouvernorat. */
export async function loadUrbanReferences(ctx:MediaCtx):Promise<UrbanSupport[]>{
 if(ctx.role!=='SA'&&(!ctx.user.tenantId||!allows(ctx.user.matrix,'media')))throw new TenantScopeError('Un espace média habilité est requis.')
 const records=await platformDb.$queryRaw<{values:unknown}[]>`SELECT "values" FROM "MediaUrbanReference" ORDER BY "code"`
 const supports:UrbanSupport[]=[],lieux=await reconnaisseurLieux(null)
 const visibility={visibilityMode:'PUBLIQUE',exclusiveBrandSlug:null,allowedBrandSlugs:[],excludedBrandSlugs:[],allowedGroups:[],allowedZones:[],visibilityConditions:null}
 for(const record of records){const releve=reference.parse(record.values),governorateCode=lieux.reconnaitre(releve.governorat,{niveau:'GOUVERNORAT'}).code,delegationCode=governorateCode?lieux.reconnaitre(releve.delegation,{niveau:'DELEGATION',parentCode:governorateCode}).code:null,support:UrbanSupport&{lat:number;lng:number}={...releve,governorateCode,delegationCode}
  if(await resolveFaceAccess(ctx,visibility,support.lat,support.lng,governorateCode??support.governorat)!=='FULL')continue
  supports.push(support)
 }
 return supports
}
/** One authorized selection source for display, CSV and scenario writes. Périmètre de la Matrice (gouvernorats et délégations) et noms de l'enseigne appliqués aux deux catalogues. */
export async function loadUrbanPark(ctx:MediaCtx):Promise<UrbanSupport[]>{
 const [references,legacy,{nom}]=await Promise.all([loadUrbanReferences(ctx),buildFacesList(ctx,{}),reconnaisseurLieux(ctx.role==='SA'?null:ctx.user.tenantId)])
 const territoire=ctx.role!=='SA'&&ctx.user.matrix?territoirePerimetre(ctx.user.matrix.stationScope):null
 // Le nom d'un relevé est « code · délégation livrée » : il suit le nom affiché.
 const sources=new Map(references.map(p=>[p.id,p.delegation]))
 return [...references,...toUrbanSupports(legacy.panels)].filter(p=>!territoire||dansTerritoire(territoire,p.governorateCode,p.delegationCode)).map(p=>({...p,governorat:nom(p.governorateCode)??p.governorat,delegation:nom(p.delegationCode)??p.delegation})).map(p=>p.name===`${p.code} · ${sources.get(p.id)}`?{...p,name:`${p.code} · ${p.delegation}`}:p)
}
