import {requestCatalog} from './request-cache'
import {socle,SOCLE_STATIONS} from './socle-cache'
import { randomUUID } from 'crypto'
import {roadLinksSchema} from '@/lib/station-roads'
import {loadRoadReferences} from './road-references'
import {CatalogConflictError} from './catalog'
import {classerReseau,reglagesClasses} from './classification'
import {stationInScope} from './matrix'
import {TenantScopeError} from './prisma-scope'
import { z } from 'zod'
import {parseStationSource} from '@/lib/station-source'
import { db, platformDb } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { STATION_INCLUDE, type StationFull, serializeStation } from '@/lib/serialize'
import type { SessionUser } from '@/lib/types'
import { codesLieu, lieuActuel } from '@/lib/territoire/rattacher'
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { catalogValues, mergeCatalogValues, objectValues, writeCatalogValues, type Values } from './catalog'

export const STATION_FIELDS = ['name','address','gouvernorat','delegation','lat','lng','status','traffic','open24','open7j','photoUrl','services','lastVerified','verifiedBy','roadLinks'] as const
export const stationPatch = z.object({
  name:z.string().trim().min(1).max(120).optional(), address:z.string().max(200).optional(),
  gouvernorat:z.string().trim().min(1).max(80).optional(),delegation:z.string().max(100).optional(),
  lat:z.number().finite().min(30).max(38).optional(),lng:z.number().finite().min(7).max(13).optional(),
  status:z.enum(['ACTIVE','RENOVATION','PROJECT','CLOSED','UNKNOWN','BRAND_CHANGE']).optional(),traffic:z.number().int().min(0).optional(),
  open24:z.boolean().optional(),open7j:z.boolean().optional(),
  photoUrl:z.union([z.literal(''),z.string().url().refine(value=>value.startsWith('https://') || value.startsWith('http://')),z.null()]).optional(),
  services:z.array(z.string()).max(40).optional(),
  roadLinks:roadLinksSchema.optional(),
})

async function buildStationRows(user?: SessionUser | null): Promise<StationFull[]> {
  const actor = user === undefined ? await getSessionUser() : user
  const [base, entries, brands, services] = await Promise.all([
    socle(SOCLE_STATIONS,()=>platformDb.station.findMany({include:STATION_INCLUDE})),catalogValues(actor,'STATION'),db.brand.findMany(),db.service.findMany(),
  ])
  const overrides = new Map(entries.map(entry=>[entry.entityId,entry]))
  const reglages=await reglagesClasses(actor??null)
  // Noms des lieux choisis par l'enseigne (R4c), posés sur une COPIE : les lignes du socle sont partagées entre enseignes.
  const noms=(await nomsEnseigne(actor?.role==='SUPER_ADMIN'?null:actor?.tenantId??null)).noms
  const avecNoms=<T extends StationFull>(r:T):T=>({...r,gouvernoratNom:(r.governorateCode&&noms.get(r.governorateCode))||r.gouvernorat,delegationNom:(r.delegationCode&&noms.get(r.delegationCode))||r.delegation})
  const rows: StationFull[] = [...base]
  for(const entry of entries.filter(entry=>entry.kind==='PRIVATE')) {
    const values=objectValues(entry.values)
    rows.push({id:entry.entityId, code:String(values.code), name:String(values.name),brandId:typeof values.brandId==='string'?values.brandId:null,
      brand:brands.find(brand=>brand.id===values.brandId)??null,gouvernorat:String(values.gouvernorat),delegation:String(values.delegation??''),governorateCode:typeof values.governorateCode==='string'?values.governorateCode:null,delegationCode:typeof values.delegationCode==='string'?values.delegationCode:null,territoryCheck:null,ecarteeLe:null,ecarteeMotif:null,situation:null,situationEtat:null,situationConfiance:null,situationRaison:null,reperes:[],address:String(values.address??''),
      lat:Number(values.lat),lng:Number(values.lng),status:String(values.status??'PROJECT'),traffic:Number(values.traffic??0),open24:Boolean(values.open24),open7j:Boolean(values.open7j),
      rating:0,reviewsCount:0,photoUrl:typeof values.photoUrl==='string'?values.photoUrl:null,lastVerified:new Date(String(values.lastVerified)),verifiedBy:String(values.verifiedBy),
      roadLinks:[],services:[],createdAt:entry.createdAt,updatedAt:entry.updatedAt})
  }
  const effectives=rows.map(row=>{
    const provenance=(row as typeof row & {history?:{newValue:string}[]}).history?.[0]
    const source=provenance?parseStationSource(JSON.parse(provenance.newValue)):undefined
    const entry=overrides.get(row.id)
    if(source)Object.assign(row,{source})
    Object.assign(row,{editVersion:`${row.updatedAt.toISOString()}:${entry?.version??0}`})
    if(!entry) return avecNoms(row)
    const values=objectValues(entry.values)
    const result=mergeCatalogValues(row,values,STATION_FIELDS)
    // Codes du référentiel posés par l'enseigne avec son lieu (R4a) : ils suivent le lieu qu'elle a saisi.
    if(typeof values.governorateCode==='string'){result.governorateCode=values.governorateCode;result.delegationCode=typeof values.delegationCode==='string'?values.delegationCode:null}
    if(source)Object.assign(result,{source:{...source,unknownFields:source.unknownFields.filter(field=>!Object.hasOwn(values,field))}})
    result.lastVerified=typeof values.lastVerified==='string'?new Date(values.lastVerified):row.lastVerified
    if(Array.isArray(values.services)) result.services=services.filter(service=>(values.services as string[]).includes(service.slug)).map(service=>({stationId:row.id,serviceId:service.id,service}))
    return avecNoms(result)
  })
  // Classe calculée sur tout le réseau, avant le périmètre : elle est la même pour toutes les personnes de l'enseigne.
  const classes=classerReseau(effectives,reglages)
  for(const row of effectives)Object.assign(row,{classification:classes.get(row.id)?.classification??null,mesuresClasse:classes.get(row.id)?.mesures??null})
  return effectives.filter(row=>stationInScope(actor?.matrix,row,actor?.tenantId??null))
}

export async function customizeStation(user: SessionUser,id:string, raw:unknown) {
  const patch=stationPatch.parse(raw)
  if(patch.roadLinks){const allowed=(await loadRoadReferences(user)).references;if(patch.roadLinks.some(link=>!allowed.includes(link.code)))throw new z.ZodError([{code:'custom',path:['roadLinks'],message:'Axe inconnu dans le référentiel de votre enseigne.'}])}
  const row=(await loadTenantStations(user)).find(row=>row.id===id)
  if(!row) return null
  if(!stationInScope(user.matrix,{...row,...patch},user.tenantId))throw new TenantScopeError('La station doit rester dans votre périmètre autorisé.')
  if(patch.services){const valid=await db.service.count({where:{slug:{in:patch.services}}});if(valid!==new Set(patch.services).size)throw new Error('Service inconnu.')}
  const dto=serializeStation(row)
  const expectedVersion=(raw as {expectedVersion?:unknown})?.expectedVersion
  if(expectedVersion!==undefined && expectedVersion!==dto.editVersion)throw new CatalogConflictError()
  const before=Object.fromEntries(Object.keys(patch).map(key=>[key,(dto as unknown as Values)[key]??null]))
  const previous=await db.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:user.tenantId!,entityType:'STATION',entityId:id}}})
  let lieu:Values={}
  if(['gouvernorat','delegation','lat','lng'].some(k=>patch[k as keyof typeof patch]!==undefined)){
   const actuel=await lieuActuel(row)
   // Position douteuse (chef-lieu par défaut) ignorée tant que personne n'en saisit une vraie.
   const avecPosition=patch.lat!==undefined||patch.lng!==undefined||!['POSITION_PAR_DEFAUT','POSITION_A_VERIFIER'].includes(row.territoryCheck??'')
   const codes=await codesLieu({gouvernorat:patch.gouvernorat??actuel.gouvernorat,delegation:patch.delegation??(patch.gouvernorat===undefined?actuel.delegation:null),lat:avecPosition?patch.lat??row.lat:null,lng:avecPosition?patch.lng??row.lng:null},{tenantId:user.tenantId,delegation:'facultative'})
   lieu={governorateCode:codes.governorateCode,delegationCode:codes.delegationCode}
  }
  await writeCatalogValues(user,'STATION',id,{...patch,...lieu,lastVerified:new Date().toISOString(),verifiedBy:user.name} as Values,before,previous?.kind==='PRIVATE'?'PRIVATE':'OVERRIDE',Number(dto.editVersion?.split(':').at(-1)??0))
  return serializeStation((await loadTenantStations(user)).find(row=>row.id===id)!)
}

export async function createPrivateStation(user:SessionUser,raw:Record<string,unknown>) {
  const values=stationPatch.required({name:true,gouvernorat:true,delegation:true,lat:true,lng:true}).parse(raw)
  if(values.roadLinks){const allowed=(await loadRoadReferences(user)).references;if(values.roadLinks.some(link=>!allowed.includes(link.code)))throw new z.ZodError([{code:'custom',path:['roadLinks'],message:'Axe inconnu dans le référentiel de votre enseigne.'}])}
  const brand=typeof raw.brandId==='string'?await db.brand.findUnique({where:{id:raw.brandId}}):await db.brand.findUnique({where:{slug:typeof raw.brandSlug==='string'?raw.brandSlug:user.brandSlug??''}})
  if(!brand || brand.isIndependents) throw new TenantScopeError('Une station doit être rattachée à une enseigne du réseau.')
  if(!stationInScope(user.matrix,{brandId:brand.id,gouvernorat:values.gouvernorat},user.tenantId))throw new TenantScopeError('Création hors de votre périmètre stations.')
  const id='private-'+randomUUID()
  const lieu=await codesLieu({gouvernorat:values.gouvernorat,delegation:values.delegation,lat:values.lat,lng:values.lng},{tenantId:user.tenantId,delegation:'facultative'})
  await writeCatalogValues(user,'STATION',id,{...values,governorateCode:lieu.governorateCode,delegationCode:lieu.delegationCode,brandId:brand.id,code:'PRV-'+randomUUID().slice(0,8).toUpperCase(),lastVerified:new Date().toISOString(),verifiedBy:user.name} as Values,{},'PRIVATE')
  return serializeStation((await loadTenantStations(user)).find(row=>row.id===id)!)
}

export async function loadTenantStations(user?:SessionUser|null):Promise<StationFull[]>{
 const actor=user===undefined?await getSessionUser():user
 return requestCatalog('stations:'+ (actor?.tenantId??'common')+':'+(actor?.id??'public'),()=>buildStationRows(actor))
}
