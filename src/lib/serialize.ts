import type { Prisma } from "@prisma/client"
import type { StationDTO } from "@/lib/types"
import {parseRoadLinks} from './station-roads'
import {parseStationSource, type StationSource} from './station-source'
import { lireReperes, lireSituation } from './situation'
import type { Mesures, StationClassification } from './station-classification'
import { couleurEnseigne } from "./enseigne-couleurs"

export type StationFull = Prisma.StationGetPayload<{
  include: { brand: true; services: { include: { service: true } } }
}> & { /** Posés par loadTenantStations, pour l'enseigne connectée. */ classification?: StationClassification | null; mesuresClasse?: Mesures | null }

export const STATION_INCLUDE = { brand: true, services: { include: { service: true } }, history:{where:{field:'SOURCE_IMPORT'},orderBy:{createdAt:'desc' as const},take:1} } satisfies Prisma.StationInclude

export function serializeStation(s: StationFull): StationDTO {
  const status=s.status
  if(status!=='UNKNOWN'&&status!=='ACTIVE'&&status!=='RENOVATION'&&status!=='PROJECT'&&status!=='CLOSED'&&status!=='BRAND_CHANGE')throw new Error('Statut de station invalide dans le référentiel.')
  const extra=s as StationFull & {source?:StationSource;history?:{newValue:string}[]}
  const source=extra.source??(extra.history?.[0]?parseStationSource(JSON.parse(extra.history[0].newValue)):undefined)
  return {
    ...(source?{source:{...source,raw:undefined,additionalSources:undefined}}:{}),
    id: s.id,
    roadLinks:parseRoadLinks(s.roadLinks),
    editVersion:(s as StationFull & {editVersion?:string}).editVersion??`${s.updatedAt.toISOString()}:0`,
    classification: s.classification ?? null,
    code: s.code,
    name: s.name,
    brandId: s.brandId,
    brandSlug: s.brand?.slug ?? null,
    brandName: s.brand?.name ?? "Enseigne à renseigner",
    brandColor: couleurEnseigne(s.brand?.slug, s.brand?.color),
    gouvernorat: s.gouvernorat,
    delegation: s.delegation,
    governorateCode: s.governorateCode ?? null,
    delegationCode: s.delegationCode ?? null,
    // Noms de l'enseigne posés par loadTenantStations (R4c) ; à défaut, les anciennes colonnes.
    gouvernoratNom: (s as StationFull & {gouvernoratNom?:string}).gouvernoratNom ?? s.gouvernorat,
    delegationNom: (s as StationFull & {delegationNom?:string|null}).delegationNom ?? s.delegation,
    territoryCheck: s.territoryCheck ?? null,
    situation: lireSituation(s),
    situationEtat: s.situation ? s.situationEtat === 'CONFIRMEE' ? 'CONFIRMEE' : 'PROPOSEE' : null,
    reperes: lireReperes(s.reperes),
    address: s.address,
    lat: s.lat,
    lng: s.lng,
    status,
    traffic: s.traffic,
    open24: s.open24,
    open7j: s.open7j,
    rating: s.rating,
    reviewsCount: s.reviewsCount,
    photoUrl: s.photoUrl,
    lastVerified: source?.unknownFields.includes('lastVerified')?'':s.lastVerified.toISOString(),
    verifiedBy: s.verifiedBy,
    services: s.services.map(ss => ss.service.slug),
  }
}
