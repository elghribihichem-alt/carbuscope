import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import pilot from '@/data/road-traffic-kairouan.json'
import { serializeStation } from '@/lib/serialize'
import { locatableStation } from '@/lib/radar-territories'
import { unqualifiedHubPosition } from '@/lib/hub-simulation'
import { stationFieldKnown } from '@/lib/station-source'
import { positionApprochee } from '@/lib/proximite-stations'
import type { SessionUser } from '@/lib/types'
import { trafficDistance, trafficLinkInput, trafficSegmentInput, trafficZoneInput, isServiceStation,
  type TrafficEntry, type TrafficLink, type TrafficPoint, type TrafficSegment, type TrafficStation,
  type TrafficWorkspace, type TrafficZone } from '@/lib/road-traffic'
import { catalogValues, CatalogConflictError, objectValues, writeCatalogValues, type Values } from './catalog'
import { allows, codesPerimetre } from './matrix-policy'
import { CODES_GOUVERNORATS, NOM_GOUVERNORAT_DEFAUT, codeGouvernorat } from '@/lib/territoire/gouvernorats'
import { codeGouvStation, nomDelegStation } from '@/lib/territoire/station'
import { requireMatrix } from './matrix'
import { TenantScopeError } from './prisma-scope'
import { loadTenantStations } from './stations'

const SEGMENT = 'TRAFFIC_SEGMENT'
const ZONE = 'TRAFFIC_ZONE'
const LINK = 'TRAFFIC_STATION_LINK'
/**
 * Le gouvernorat d'un tronçon ou d'une zone est enregistré en toutes lettres. À la lecture, toute écriture connue
 * (« Kef », « Béja ») devient le nom par défaut du référentiel : l'écran compare des valeurs identiques et affiche le nom de l'enseigne.
 */
const nomStable = (valeur: string | null | undefined) => NOM_GOUVERNORAT_DEFAUT.get(codeGouvernorat(valeur) ?? '') ?? null
const gouvernoratStable = <T extends { governorate: string }>(row: T): T => ({ ...row, governorate: nomStable(row.governorate) ?? row.governorate })
const pilotSegments: TrafficSegment[] = pilot.segments.map(({ id, version, shared, ...values }) => ({
  ...trafficSegmentInput.parse(values), id, version, shared,
}))
const pilotZones: TrafficZone[] = pilot.zones.map(({ id, version, shared, ...values }) => ({
  ...trafficZoneInput.parse(values), id, version, shared,
}))

export function trafficActor(actor: SessionUser | null): asserts actor is SessionUser & { tenantId: string } {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour utiliser Trafic routier.')
}

export async function roadTrafficWorkspace(actor: SessionUser | null): Promise<TrafficWorkspace> {
  trafficActor(actor)
  await requireMatrix(actor, 'traffic')
  // Un tronçon ne porte qu'un gouvernorat : il faut le gouvernorat entier dans le périmètre.
  const permis = actor.matrix?.stationScope.type === 'GOVERNORATS' ? codesPerimetre(actor.matrix.stationScope) : CODES_GOUVERNORATS
  const governorates = permis.flatMap(code => nomStable(code) ?? []).sort((a, b) => a.localeCompare(b, 'fr'))
  const stationsAvailable = allows(actor.matrix, 'stations')
  const ownOnly = actor.matrix?.stationScope.type === 'OWN_NETWORK'
  const sales = allows(actor.matrix, 'traffic', 'manage')
  const [segmentsRows, zoneRows, linkRows, stationRows, services] = await Promise.all([
    catalogValues(actor, SEGMENT), catalogValues(actor, ZONE), catalogValues(actor, LINK),
    stationsAvailable ? loadTenantStations(actor) : [],
    stationsAvailable ? platformDb.service.findMany({ select: { slug: true, name: true } }) : [],
  ])
  const segments = [...pilotSegments, ...segmentsRows.flatMap(row => {
    const parsed = trafficSegmentInput.safeParse(row.values)
    return parsed.success ? [{ ...parsed.data, id: row.entityId, version: row.version, shared: false }] : []
  })].map(gouvernoratStable).filter(row => governorates.includes(row.governorate))
  const segmentIds = new Set(segments.map(row => row.id))
  const zones = [...pilotZones, ...zoneRows.flatMap(row => {
    const parsed = trafficZoneInput.safeParse(row.values)
    return parsed.success ? [{ ...parsed.data, id: row.entityId, version: row.version, shared: false }] : []
  })].map(gouvernoratStable).filter(row => governorates.includes(row.governorate))
    .map(row => ({ ...row, segmentIds: row.segmentIds.filter(id => segmentIds.has(id)) }))

  const names = new Map<string, string>(services.map(service => [service.slug, service.name] as const))
  const stations: TrafficStation[] = stationRows.map(serializeStation).flatMap(row => {
    const governorate = nomStable(codeGouvStation(row))
    if (!governorate || !governorates.includes(governorate) || (ownOnly && row.brandId !== actor.tenantId)) return []
    const located = locatableStation(row) && stationFieldKnown(row, 'lat') && stationFieldKnown(row, 'lng') && !unqualifiedHubPosition(row.source)
    return [{
      id: row.id, code: row.code, name: row.name, brandSlug: row.brandSlug, brandName: row.brandName, brandColor: row.brandColor,
      status: row.status, delegation: nomDelegStation(row), roadLinks: row.roadLinks, own: row.brandId === actor.tenantId, governorate,
      point: located ? [row.lng, row.lat] : null, aRelever: positionApprochee(row), services: row.services.map(slug => names.get(slug) ?? slug),
      servicesKnown: stationFieldKnown(row, 'services'), nearest: null,
    }]
  })
  const duplicated = new Map<string, number>()
  for (const station of stations) {
    if (!station.point) continue
    const key = station.point.join(',')
    duplicated.set(key, (duplicated.get(key) ?? 0) + 1)
  }
  for (const station of stations) if (station.point && duplicated.get(station.point.join(','))! > 1) station.point = null
  const competing = stations.filter(row => row.point && !row.aRelever && row.brandSlug && isServiceStation(row))
  for (const station of stations) {
    if (!station.point || station.aRelever || !station.brandSlug) continue
    for (const other of competing) {
      if (station.brandSlug === other.brandSlug) continue
      const km = trafficDistance(station.point, other.point!)
      if (!station.nearest || station.nearest.km > km) station.nearest = { name: other.name, km }
    }
  }
  const stationById = new Map(stations.map(row => [row.id, row]))
  const segmentById = new Map(segments.map(row => [row.id, row]))
  const links: TrafficLink[] = linkRows.flatMap(row => {
    const parsed = trafficLinkInput.safeParse(row.values)
    if (!parsed.success) return []
    const { sales: recordedSales, ...link } = parsed.data
    const station = stationById.get(link.stationId)
    const segment = segmentById.get(link.segmentId)
    if (!station || !segment || segment.governorate !== station.governorate) return []
    return [{ ...link, ...(sales && station.own ? { sales: recordedSales ?? null } : {}), id: row.entityId, version: row.version, shared: false }]
  })
  return {
    tenantName: actor.brandName ?? 'Enseigne', governorates, segments, zones, stations, links, stationsAvailable,
    permissions: { create: allows(actor.matrix, 'traffic', 'create'), update: allows(actor.matrix, 'traffic', 'update'), export: allows(actor.matrix, 'traffic', 'export'), sales },
  }
}

export class TrafficInputError extends Error {}

async function checkGeometry(governorate: string, geometry: { type: string; coordinates: unknown }, point?: TrafficPoint) {
  const [result] = await platformDb.$queryRaw<{ valid: boolean; inside: boolean; related: boolean }[]>(Prisma.sql`
    WITH shape AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}),4326) AS geom),
    territory AS (
      SELECT a.geometry FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON a."datasetId"=d.id
      WHERE d.active AND a.level='governorate' AND a.code=${codeGouvernorat(governorate) ?? ''}
    )
    SELECT ST_IsValid(shape.geom) AS valid,
      CASE WHEN ST_IsValid(shape.geom) THEN EXISTS (SELECT 1 FROM territory WHERE ST_Covers(territory.geometry,shape.geom)
        ${point ? Prisma.sql`AND ST_Covers(territory.geometry, ST_SetSRID(ST_MakePoint(${point[0]},${point[1]}),4326))` : Prisma.empty}) ELSE false END AS inside,
      CASE WHEN ST_IsValid(shape.geom) THEN ${point
        ? geometry.type === 'Polygon'
          ? Prisma.sql`ST_Covers(shape.geom, ST_SetSRID(ST_MakePoint(${point[0]},${point[1]}),4326))`
          : Prisma.sql`ST_DWithin(shape.geom::geography, ST_SetSRID(ST_MakePoint(${point[0]},${point[1]}),4326)::geography,250)`
        : Prisma.sql`true`} ELSE false END AS related
    FROM shape`)
  if (!result?.valid) throw new TrafficInputError('Le tracé se croise ou sa géométrie est invalide.')
  if (!result.inside) throw new TrafficInputError('Le tracé et le repère doivent rester dans le gouvernorat sélectionné.')
  if (!result.related) throw new TrafficInputError(geometry.type === 'Polygon'
    ? 'Placez le repère à l’intérieur du périmètre.'
    : 'Placez le poste de comptage à moins de 250 m du tracé.')
}

export async function saveTrafficEntry(actor: SessionUser | null, input: TrafficEntry) {
  trafficActor(actor)
  await requireMatrix(actor, 'traffic', input.entry ? 'update' : 'create')
  const current = await roadTrafficWorkspace(actor)
  const id = input.entry?.id ?? randomUUID()
  const version = input.entry?.version ?? 0
  let entityType: typeof SEGMENT | typeof ZONE | typeof LINK
  let values: Values

  if (input.kind === 'segment') {
    entityType = SEGMENT
    const edited = input.entry ? current.segments.find(row => row.id === id && !row.shared) : null
    if (input.entry && !edited) throw new TenantScopeError('Tronçon privé introuvable dans votre périmètre.')
    const { governorate, geometry, measurement } = input.data
    if (!current.governorates.includes(governorate) || edited && edited.governorate !== governorate) throw new TenantScopeError('Gouvernorat hors du périmètre de modification.')
    await checkGeometry(governorate, { type: 'MultiLineString', coordinates: geometry }, measurement?.point ?? undefined)
    values = input.data
  } else if (input.kind === 'zone') {
    entityType = ZONE
    const edited = input.entry ? current.zones.find(row => row.id === id && !row.shared) : null
    if (input.entry && !edited) throw new TenantScopeError('Zone privée introuvable dans votre périmètre.')
    const { governorate, polygon, point, segmentIds } = input.data
    if (!current.governorates.includes(governorate) || edited && edited.governorate !== governorate) throw new TenantScopeError('Gouvernorat hors du périmètre de modification.')
    if (segmentIds.some(id => !current.segments.some(row => row.id === id && row.governorate === governorate))) {
      throw new TenantScopeError('Choisissez des tronçons du même gouvernorat et de votre périmètre.')
    }
    const ring = polygon && (polygon.at(-1)!.join(',') === polygon[0].join(',') ? polygon : [...polygon, polygon[0]])
    await checkGeometry(governorate, ring ? { type: 'Polygon', coordinates: [ring] } : { type: 'Point', coordinates: point }, ring ? point : undefined)
    values = input.data
  } else {
    entityType = LINK
    const { stationId, segmentId, sales } = input.data
    const station = current.stations.find(row => row.id === stationId)
    const segment = current.segments.find(row => row.id === segmentId)
    if (!station || !segment || station.governorate !== segment.governorate) throw new TenantScopeError('Station ou tronçon introuvable dans votre périmètre.')
    if (sales !== undefined && (!station.own || !current.permissions.sales)) throw new TenantScopeError('Les ventes nécessitent le droit Administrer et une station de votre enseigne.')
    const edited = current.links.find(row => row.stationId === stationId && row.segmentId === segmentId)
    if (edited && !input.entry) throw new CatalogConflictError()
    if (input.entry && (edited?.id !== id || id !== stationId + ':' + segmentId)) throw new TenantScopeError('Rattachement privé introuvable.')
    values = input.data
  }
  const key = input.kind === 'link' ? input.data.stationId + ':' + input.data.segmentId : id
  const previous = input.entry ? await platformDb.tenantCatalogValue.findUnique({
    where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType, entityId: key } },
    select: { values: true },
  }) : null
  await writeCatalogValues(actor, entityType, key, values, objectValues(previous?.values), 'PRIVATE', version, input.kind === 'link' ? ['sales'] : [])
}
