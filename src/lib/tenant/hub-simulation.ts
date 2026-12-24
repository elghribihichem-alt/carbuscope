import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { locatableStation } from '@/lib/radar-territories'
import { stationFieldKnown } from '@/lib/station-source'
import { positionApprochee } from '@/lib/proximite-stations'
import type { SessionUser } from '@/lib/types'
import {
  MANUAL_ROAD_DISTANCE_M, hubPositionCounts, rankHubPoints, unqualifiedHubPosition, type HubBounds, type HubCoordinates, type HubSimulationInput, type HubSimulationOptions,
  type HubSimulationResult, type HubSimulationStation,
} from '@/lib/hub-simulation'
import { snapHubPositions, type RoadPosition } from './hub-road-reference'
import { loadCompetitionReference } from './competition-reference'
import { loadDistricts } from './districts'
import { allows, codesPerimetre } from './matrix-policy'
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { nommerZones } from '@/lib/territoire/zones'
import { codeGouvStation } from '@/lib/territoire/station'
import { TenantScopeError } from './prisma-scope'

type Area = { code: string; name: string; parent: string | null; bounds: HubBounds; level: 'governorate' | 'delegation' }
type Catalogue = { id: string; source: string; receivedOn: Date; importedAt: Date; areas: Area[] }

export class HubSimulationUnavailable extends Error {}
export class HubPlacementError extends Error {}

function mergeBounds(areas: Area[]): HubBounds {
  return [Math.min(...areas.map(area => area.bounds[0])), Math.min(...areas.map(area => area.bounds[1])),
    Math.max(...areas.map(area => area.bounds[2])), Math.max(...areas.map(area => area.bounds[3]))]
}

export async function hubSimulationOptions(actor: SessionUser): Promise<HubSimulationOptions & { districtMembers: Record<string, string[]> }> {
  if (!actor.tenantId || actor.role === 'SUPER_ADMIN' || !allows(actor.matrix, 'hubs') || !allows(actor.matrix, 'stations')) {
    throw new TenantScopeError('La simulation exige l’accès à Mobility Hubs et au référentiel Stations de votre enseigne.')
  }
  const [{ noms }, rows, { districts }] = await Promise.all([
    nomsEnseigne(actor.tenantId),
    platformDb.$queryRaw<Catalogue[]>`SELECT d.id,d.source,d."receivedOn",d."importedAt",
      COALESCE(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'parent',a."parentCode",'level',a.level,
        'bounds',jsonb_build_array(ST_XMin(a.geometry),ST_YMin(a.geometry),ST_XMax(a.geometry),ST_YMax(a.geometry))) ORDER BY a.code)
      FILTER (WHERE a.code IS NOT NULL),'[]'::jsonb) AS areas
      FROM "AdministrativeDataset" d LEFT JOIN "AdministrativeArea" a ON a."datasetId"=d.id
      WHERE d.active GROUP BY d.id`,
    loadDistricts(actor),
  ])
  const current = rows[0]
  if (!current?.areas.length) throw new HubSimulationUnavailable('Le référentiel des limites administratives est indisponible.')
  const scope = actor.matrix?.stationScope
  const areas = nommerZones(current.areas, noms), allowed = new Set(scope ? codesPerimetre(scope) : [])
  const governorates = areas.filter(area => area.level === 'governorate' && (scope?.type !== 'GOVERNORATS' || allowed.has(area.code)))
  const govCodes = new Set(governorates.map(gov => gov.code))
  const districtMembers = Object.fromEntries(districts.map(district => [district.id, district.codes.filter(code => govCodes.has(code))]))
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'fr')
  return {
    territories: {
      district: districts.filter(district => districtMembers[district.id].length === district.gouvernorats.length).map(({ id, name }) => ({ id, name, parent: null, bounds: mergeBounds(governorates.filter(gov => districtMembers[id].includes(gov.code))) })).sort(byName),
      governorate: governorates.map(({ code, name, bounds }) => ({ id: code, name, parent: null, bounds })).sort(byName),
      delegation: areas.filter(area => area.level === 'delegation' && area.parent && govCodes.has(area.parent)).map(({ code, name, parent, bounds }) => ({ id: code, name, parent, bounds })).sort(byName),
    },
    dataset: { version: current.id, source: current.source, receivedOn: current.receivedOn.toISOString().slice(0, 10), importedAt: current.importedAt.toISOString() },
    rivalsAvailable: scope?.type !== 'OWN_NETWORK', canExport: allows(actor.matrix, 'hubs', 'export'), districtMembers,
  }
}

async function orderedGrid(dataset: string, codes: string[], stations: HubSimulationStation[], radius: number, step: number) {
  if (!stations.length) return []
  const coordinates = JSON.stringify(stations.map(({ lat, lng }) => ({ lat, lng })))
  // The expanded boxes seed a bounded grid near the visible stations. Only a centre
  // actually covered by an authoritative administrative geometry enters the ranking.
  return platformDb.$queryRaw<HubCoordinates[]>(Prisma.sql`
    WITH zones AS MATERIALIZED (
      SELECT geometry, ST_Envelope(ST_Transform(geometry,32632)) AS bounds
      FROM "AdministrativeArea" WHERE "datasetId"=${dataset} AND code IN (${Prisma.join(codes)})
    ), station_points AS (
      SELECT ST_Transform(ST_SetSRID(ST_MakePoint(s.lng,s.lat),4326),32632) AS geom
      FROM jsonb_to_recordset(${coordinates}::jsonb) AS s(lat float8,lng float8)
    ), cells AS (
      SELECT DISTINCT cell.i,cell.j FROM station_points s
      CROSS JOIN LATERAL ST_SquareGrid(${step}::float8,ST_Expand(s.geom,${radius * 1.01 + step}::float8)) AS cell
      WHERE EXISTS (SELECT 1 FROM zones z WHERE ST_DWithin(z.bounds,s.geom,${radius * 1.01 + step}::float8))
    ), candidates AS MATERIALIZED (
      SELECT ST_Transform(ST_SetSRID(ST_MakePoint((i+0.5)*${step},(j+0.5)*${step}),32632),4326) AS geom FROM cells
    )
    SELECT ST_Y(p.geom) AS lat,ST_X(p.geom) AS lng FROM candidates p
    WHERE EXISTS (SELECT 1 FROM zones z WHERE ST_Covers(z.geometry,p.geom))
  `)
}

async function positionsInside<T extends HubCoordinates>(dataset: string, codes: string[], positions: T[]) {
  if (!positions.length) return []
  const input = positions.map(({ lat, lng }, id) => ({ lat, lng, id }))
  const rows = await platformDb.$queryRaw<{ id: number }[]>(Prisma.sql`
    WITH pts AS (SELECT p.id,ST_SetSRID(ST_MakePoint(p.lng,p.lat),4326) AS geom
      FROM jsonb_to_recordset(${JSON.stringify(input)}::jsonb) AS p(id int,lat float8,lng float8))
    SELECT p.id FROM pts p WHERE EXISTS (SELECT 1 FROM "AdministrativeArea" a
      WHERE a."datasetId"=${dataset} AND a.code IN (${Prisma.join(codes)}) AND ST_Covers(a.geometry,p.geom))
    ORDER BY p.id`)
  return rows.map(row => positions[row.id])
}

/** Codes officiels du contour qui contient chaque point ; les noms sont posés ensuite pour l'enseigne. */
type Lieu = { governorateCode: string | null; delegationCode: string | null }
async function locateFromGeometry(dataset: string, positions: (HubCoordinates & { id: string })[]) {
  if (!positions.length) return new Map<string, Lieu>()
  const rows = await platformDb.$queryRaw<(Lieu & { id: string })[]>`
    WITH pts AS (SELECT p.id,ST_SetSRID(ST_MakePoint(p.lng,p.lat),4326) AS geom
      FROM jsonb_to_recordset(${JSON.stringify(positions.map(({id,lat,lng}) => ({id,lat,lng})))}::jsonb) AS p(id text,lat float8,lng float8)),
    areas AS (SELECT p.id,a.code,a.name,a.level,a."parentCode" FROM pts p JOIN "AdministrativeArea" a
      ON a."datasetId"=${dataset} AND ST_Covers(a.geometry,p.geom)),
    govs AS (SELECT id,min(code) AS code FROM areas WHERE level='governorate' GROUP BY id HAVING count(*)=1),
    dels AS (SELECT a.id,min(a.code) AS code FROM areas a JOIN govs g ON g.id=a.id AND g.code=a."parentCode"
      WHERE a.level='delegation' GROUP BY a.id HAVING count(*)=1)
    SELECT p.id,g.code AS "governorateCode",d.code AS "delegationCode" FROM pts p
      LEFT JOIN govs g ON g.id=p.id LEFT JOIN dels d ON d.id=p.id`
  return new Map(rows.map(({ id, ...location }) => [id, location]))
}

async function fleetContext(actor: SessionUser, governorates: HubSimulationOptions['territories']['governorate']): Promise<HubSimulationResult['fleet']> {
  const allowed = allows(actor.matrix, 'demography') && await platformDb.demographicAccess.findUnique({ where: { userId: actor.id }, select: { userId: true } })
  const rows = allowed ? await platformDb.governoratStat.findMany({
    where: { isoCode: { in: governorates.map(gov => gov.id) } },
    select: { isoCode: true, vehicles: true, estimated: true, updatedAt: true },
  }) : []
  return governorates.map(gov => {
    const row = rows.find(item => item.isoCode === gov.id)
    return {
      governorate: gov.name, vehicles: row?.vehicles ?? null, estimated: row?.estimated ?? false,
      source: row ? 'Référentiel Démographie · millésime de référence INS 2024' : allowed ? 'Donnée indisponible' : 'Accès Démographie requis',
      updatedOn: row?.updatedAt?.toISOString().slice(0, 10) ?? null,
    }
  })
}

export async function simulateHub(actor: SessionUser, input: HubSimulationInput): Promise<HubSimulationResult> {
  const options = await hubSimulationOptions(actor)
  const territory = options.territories[input.level].find(area => area.id === input.territory)
  if (!territory) throw new TenantScopeError('Ce territoire est indisponible dans votre périmètre.')
  if (!options.rivalsAvailable && input.rivals > 0) throw new TenantScopeError('La Matrice limite ce compte au réseau propre. Le seuil des stations rivales doit être à zéro.')
  const codes = input.level === 'district' ? options.districtMembers[territory.id] : [territory.id]
  const governorateCodes = territory.parent ? [territory.parent] : codes
  const [reference, fleet] = await Promise.all([
    loadCompetitionReference(actor), fleetContext(actor, options.territories.governorate.filter(gov => governorateCodes.includes(gov.id))),
  ])
  const stations: HubSimulationStation[] = []
  const excluded = { status: 0, position: 0, positionQuality: 0 }
  const positionCounts = hubPositionCounts(reference.stations.filter(locatableStation))
  for (const station of reference.stations) {
    if (station.status !== 'ACTIVE' && station.status !== 'UNKNOWN') { excluded.status++; continue }
    const status = station.status === 'ACTIVE' && stationFieldKnown(station, 'status') ? 'ACTIVE' : 'UNKNOWN'
    if (!locatableStation(station) || !stationFieldKnown(station, 'lat') || !stationFieldKnown(station, 'lng')) { excluded.position++; continue }
    const { lat, lng, id, code, name, brandName, brandSlug, address, source } = station
    if (positionApprochee(station) || unqualifiedHubPosition(source) || (positionCounts.get(lat + ':' + lng) ?? 0) > 1) { excluded.positionQuality++; continue }
    stations.push({ lat, lng, id, code, name, brand: brandName, brandId: brandSlug!, own: brandSlug === reference.ownBrand,
      governorate: '', delegation: '', governorateCode: codeGouvStation(station), delegationCode: station.delegationCode ?? null, address, status, source: source?.provider ?? null, sourceDate: source?.declaredSourceDate || source?.deliveryDate || null })
  }
  const dataset = options.dataset.version
  const gridStepM = input.radius / 5
  const requested = input.placement ?? await orderedGrid(dataset, codes, stations, input.radius, gridStepM)
  if (input.placement && (await positionsInside(dataset, codes, requested)).length !== requested.length) {
    throw new HubPlacementError('Placez le point à l’intérieur du territoire de simulation.')
  }
  const snapped = await snapHubPositions(requested, input.placement ? MANUAL_ROAD_DISTANCE_M : Math.ceil(gridStepM / Math.SQRT2) + 5, Boolean(input.placement))
  if (input.placement && snapped.some(point => !point)) {
    throw new HubPlacementError('Aucune voie principale cartographiée à moins de 80 m. Placez le point plus près d’un axe structurant.')
  }
  const key = ({lat,lng}: HubCoordinates) => lat + ':' + lng
  const candidates = [...new Map(snapped.filter((point): point is RoadPosition => point !== null).map(point => [key(point), point])).values()]
  const positions = await positionsInside(dataset, codes, candidates)
  if (input.placement && positions.length !== requested.length) {
    throw new HubPlacementError('Choisissez un point sur une voie du territoire. Chaque marqueur doit avoir sa propre position.')
  }
  const roads = new Map(positions.map(point => [key(point), point.road]))
  const ranked = rankHubPoints(positions, stations, input)
  const linkedStations = [...new Map(ranked.points.flatMap(point => point.links.map(link => [link.id, link] as const))).values()]
  const locations = await locateFromGeometry(dataset, [...linkedStations, ...ranked.points.map((point, index) => ({ ...point, id: 'candidate:' + index }))])
  const { noms } = await nomsEnseigne(actor.tenantId), nom = (code: string | null | undefined) => (code ? noms.get(code) ?? null : null)
  const points = ranked.points.map((point, index) => {
    const location = locations.get('candidate:' + index)
    return { ...point, governorate: nom(location?.governorateCode), delegation: nom(location?.delegationCode),
      road: roads.get(key(point))!, links: point.links.map(link => {
        const geo = locations.get(link.id)
        const agrees = geo?.governorateCode && geo.governorateCode === link.governorateCode
          && geo.delegationCode && (!link.delegationCode || geo.delegationCode === link.delegationCode)
        return { ...link, governorate: nom(geo?.governorateCode) ?? '', delegation: nom(geo?.delegationCode) ?? '', address: agrees ? link.address : '' }
      }) }
  })
  const report = {
    input, territoryName: territory.parent ? `${territory.name} · ${options.territories.governorate.find(gov => gov.id === territory.parent)?.name ?? ''}` : territory.name,
    tenantName: actor.brandName || reference.ownBrand, scopeLabel: reference.scopeLabel,
    rivalsAvailable: options.rivalsAvailable, restricted: reference.restricted, canExport: options.canExport,
    dataset: options.dataset, bounds: territory.bounds, referenceVersion: reference.version, gridStepM, testedPoints: positions.length,
    ...ranked, points, fleet, excluded,
  }
  const snapshot = createHash('sha256').update(JSON.stringify([actor.id, actor.tenantId, actor.matrix?.revision, report])).digest('hex')
  return { ...report, snapshot, generatedAt: new Date().toISOString() }
}
