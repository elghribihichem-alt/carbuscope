import { z } from 'zod'
import { haversineKm } from './geo'
import type { StationSource } from './station-source'
import type { AdministrativeMetadata } from './administrative-contract'

export const HUB_SIM_LEVELS = { district: 'District', governorate: 'Gouvernorat', delegation: 'Délégation' } as const
export const HUB_SIM_RADII = [500, 1000, 2000, 3000, 5000] as const
export const HUB_SIM_METHOD = 'Implantation · axes structurants v2'
export const MANUAL_ROAD_DISTANCE_M = 80
const coordinates = z.object({ lat: z.number().finite().min(30).max(37.8), lng: z.number().finite().min(7.3).max(12.1) }).strict()
export const HUB_SIM_LIMIT = 'Points à prospecter. La disponibilité foncière, les accès et la fréquentation nécessitent une vérification terrain.'
export const hubSimulationInput = z.object({
  level: z.enum(['district', 'governorate', 'delegation']),
  territory: z.string().regex(/^[A-Za-z0-9-]{1,60}$/),
  radius: z.union(HUB_SIM_RADII.map(value => z.literal(value))),
  own: z.number().int().min(0).max(1000),
  rivals: z.number().int().min(0).max(1000),
  placement: z.array(coordinates).min(1).max(2).optional(),
}).strict().refine(({ own, rivals }) => own + rivals > 0, { message: 'Fixez au moins un seuil supérieur à zéro.' })

export type HubSimulationInput = z.infer<typeof hubSimulationInput>
export type HubBounds = [west: number, south: number, east: number, north: number]
export type HubSimulationTerritory = { id: string; name: string; parent: string | null; bounds: HubBounds }
export type HubSimulationOptions = {
  territories: Record<HubSimulationInput['level'], HubSimulationTerritory[]>
  dataset: AdministrativeMetadata
  rivalsAvailable: boolean
  canExport: boolean
}

export type HubCoordinates = z.infer<typeof coordinates>
export type HubRoad = { name: string; classification: string; sourceDate: string; distanceM: number }
export type HubSimulationStation = HubCoordinates & {
  id: string; code: string; name: string; brand: string; brandId: string; own: boolean;
  governorate: string; delegation: string; governorateCode?: string | null; delegationCode?: string | null; address: string; status: 'ACTIVE' | 'UNKNOWN';
  source: string | null; sourceDate: string | null;
}
export type HubStationLink = HubSimulationStation & { distanceM: number }
type SiteScore = HubCoordinates & {
  own: number; rivals: number; rivalBrands: number; missingOwn: number; missingRivals: number;
  links: HubStationLink[];
}
export type HubSimulationPoint = SiteScore & {
  governorate: string | null; delegation: string | null; road: HubRoad;
  additionalOwn: number; additionalRivals: number; shared: number;
}
export type HubSimulationResult = {
  input: HubSimulationInput; territoryName: string; tenantName: string; scopeLabel: string;
  rivalsAvailable: boolean; restricted: boolean; canExport: boolean; generatedAt: string; snapshot: string;
  dataset: AdministrativeMetadata; referenceVersion: string; gridStepM: number; testedPoints: number;
  eligible: boolean; bounds: HubBounds; points: HubSimulationPoint[]; uniqueOwn: number; uniqueRivals: number;
  fleet: { governorate: string; vehicles: number | null; estimated: boolean; source: string; updatedOn: string | null }[];
  excluded: { status: number; position: number; positionQuality: number };
}

export function unqualifiedHubPosition(source: StationSource | undefined): boolean {
  const quality = typeof source?.coordinateQuality === 'string' ? source.coordinateQuality.trim().toLocaleLowerCase('fr') : ''
  const shared = source?.sharedCoordinates
  return quality === 'approximation ville' || quality === 'rapprochement cartographique'
    || (typeof shared === 'number' ? shared > 0 : typeof shared === 'string' && shared.trim().toLocaleLowerCase('fr') === 'oui')
}

export function hubPositionCounts(stations: HubCoordinates[]) {
  const counts = new Map<string, number>()
  for (const station of stations) {
    const key = station.lat + ':' + station.lng
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

export function hubPointColor(index: number, approximate = false): string {
  if (approximate) return '#975916'
  return index === 0 ? '#15575b' : '#78436f'
}

export const hubRadiusLabel = (metres: number) => metres < 1000 ? `${metres} m` : `${metres / 1000} km`
export const hubDistanceLabel = (metres: number) => metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`

export function hubSimulationReason(point: HubSimulationPoint, result: HubSimulationResult, index: number): string {
  if (point.missingOwn || point.missingRivals) {
    const missing = [point.missingOwn ? `${point.missingOwn} du réseau` : '', point.missingRivals ? `${point.missingRivals} rivale(s)` : ''].filter(Boolean)
    return `${result.input.placement ? 'Position choisie' : 'Meilleure zone approchante'}. Stations manquantes pour atteindre les seuils : ${missing.join(' et ')}.`
  }
  if (index === 0 && result.input.placement) return 'Position choisie sur la carte. Seuils atteints.'
  if (index === 0) return result.input.rivals > 0 ? 'Seuils atteints. Priorité à la concentration de stations rivales, puis à la présence du réseau.' : 'Seuils atteints. Priorité à la couverture du réseau de l’enseigne.'
  return `Apporte ${point.additionalOwn} station(s) du réseau et ${point.additionalRivals} station(s) rivale(s) supplémentaires. ${point.shared} station(s) en commun.`
}

function buildStationIndex(stations: HubSimulationStation[], radius: number) {
  // Cell dimensions cover the search radius in both axes over the Tunisian envelope.
  const latStep = radius / 110_000
  const lngStep = radius / 85_000
  const key = (x: number, y: number) => `${x}:${y}`
  const grid = new Map<string, HubSimulationStation[]>()
  for (const station of stations) {
    const cell = key(Math.floor(station.lng / lngStep), Math.floor(station.lat / latStep))
    const entries = grid.get(cell) ?? []
    entries.push(station)
    grid.set(cell, entries)
  }
  return (point: HubCoordinates) => {
    const x = Math.floor(point.lng / lngStep), y = Math.floor(point.lat / latStep)
    const links: HubStationLink[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const station of grid.get(key(x + dx, y + dy)) ?? []) {
        const distanceM = haversineKm(point.lat, point.lng, station.lat, station.lng) * 1000
        if (distanceM <= radius) links.push({ ...station, distanceM })
      }
    }
    return links
  }
}

function comparePoints(a: SiteScore, b: SiteScore, prioritizeRivals: boolean) {
  const rivalry = b.rivals - a.rivals || b.rivalBrands - a.rivalBrands
  return a.missingOwn + a.missingRivals - b.missingOwn - b.missingRivals
    || a.missingOwn - b.missingOwn
    || (prioritizeRivals ? rivalry || b.own - a.own : b.own - a.own || rivalry)
    || a.links.reduce((sum, link) => sum + link.distanceM, 0) - b.links.reduce((sum, link) => sum + link.distanceM, 0)
    || a.lat - b.lat || a.lng - b.lng
}

function formatPoint(point: SiteScore, additionalOwn: number, additionalRivals: number) {
  return { ...point, links: [...point.links].sort((a, b) => Number(b.own) - Number(a.own) || a.distanceM - b.distanceM || a.code.localeCompare(b.code)),
    additionalOwn, additionalRivals, shared: point.links.length - additionalOwn - additionalRivals }
}

export function rankHubPoints(positions: HubCoordinates[], stations: HubSimulationStation[], input: HubSimulationInput) {
  const stationLinks = buildStationIndex([...new Map(stations.map(station => [station.id, station])).values()], input.radius)
  const score = (position: HubCoordinates) => {
    const links = stationLinks(position)
    const own = links.filter(link => link.own).length
    const rivals = links.length - own
    const rivalBrands = new Set(links.filter(link => !link.own).map(link => link.brandId)).size
    return { lat: position.lat, lng: position.lng, links, own, rivals, rivalBrands, missingOwn: Math.max(0, input.own - own), missingRivals: Math.max(0, input.rivals - rivals) }
  }
  if (input.placement) {
    const covered = new Set<string>()
    const points = positions.map(position => {
      const point = score(position)
      let additionalOwn = 0, additionalRivals = 0
      for (const link of point.links) {
        if (covered.has(link.id)) continue
        covered.add(link.id)
        if (link.own) additionalOwn++
        else additionalRivals++
      }
      return formatPoint(point, additionalOwn, additionalRivals)
    })
    return { eligible: points.length > 0 && points.every(point => !point.missingOwn && !point.missingRivals), points,
      uniqueOwn: points.reduce((sum, point) => sum + point.additionalOwn, 0), uniqueRivals: points.reduce((sum, point) => sum + point.additionalRivals, 0) }
  }
  const shortlist: SiteScore[] = []
  let best: SiteScore | null = null
  const compare = (a: SiteScore, b: SiteScore) => comparePoints(a, b, input.rivals > 0)
  for (const position of positions) {
    const point = score(position)
    if (!point.links.length) continue
    if (!best || compare(point, best) < 0) best = point
    if (!point.missingOwn && !point.missingRivals) shortlist.push(point)
  }
  if (!best) return { eligible: false, points: [], uniqueOwn: 0, uniqueRivals: 0 }
  const eligible = shortlist.length > 0
  const covered = new Set(best.links.map(link => link.id))
  let second: { point: SiteScore; own: number; rivals: number } | undefined
  for (const point of shortlist) {
    if (point === best) continue
    let own = 0, rivals = 0
    for (const link of point.links) {
      if (covered.has(link.id)) continue
      if (link.own) own++
      else rivals++
    }
    if (own + rivals === 0) continue
    if (!second || own + rivals > second.own + second.rivals || (own + rivals === second.own + second.rivals && compare(point, second.point) < 0)) {
      second = { point, own, rivals }
    }
  }
  return {
    eligible, points: [formatPoint(best, best.own, best.rivals), ...(second ? [formatPoint(second.point, second.own, second.rivals)] : [])],
    uniqueOwn: best.own + (second?.own ?? 0), uniqueRivals: best.rivals + (second?.rivals ?? 0),
  }
}
