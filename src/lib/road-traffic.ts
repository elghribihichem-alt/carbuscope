import { z } from 'zod'
import type { StationDTO } from './types'
import { haversineKm } from './geo'

export const ROAD_CLASSES = { MOTORWAY: 'Autoroute', NATIONAL: 'Route nationale', REGIONAL: 'Route régionale', URBAN: 'Voirie urbaine', LOCAL: 'Route locale' } as const
export const ZONE_TYPES = { RESIDENTIAL: 'Résidentielle', BUSINESS: 'Zone d’activité', MIXED: 'Mixte', OTHER: 'À qualifier' } as const
export const DIRECTIONS = { UNKNOWN: 'Sens à confirmer', FORWARD: 'Vers la fin du tronçon', REVERSE: 'Vers le début du tronçon', BOTH: 'Les deux sens' } as const
export const LEVELS = { UNKNOWN: 'Non documenté', LOW: 'Faible', MEDIUM: 'Moyen', HIGH: 'Élevé' } as const
export const MEASURE_TYPES = { ANNUAL: 'TMJA documenté', ESTIMATED: 'Estimation journalière' } as const
export const PILOT_GOVERNORATE = 'Kairouan'
export const PILOT_CENTER: [number, number] = [35.56, 10.12]

const label = (max = 120) => z.string().trim().min(2).max(max)
const id = z.string().regex(/^[\w:-]{1,220}$/)
const day = z.iso.date()
const year = z.number().int().min(1960).max(2100)
export const trafficPoint = z.tuple([z.number().min(7.3).max(12.1), z.number().min(30).max(37.8)])
export type TrafficPoint = z.infer<typeof trafficPoint>
const path = z.array(trafficPoint).min(2).max(400).refine(points => new Set(points.map(point => point.join(','))).size >= 2, 'Le tracé doit contenir deux points distincts.')
const contour = z.array(trafficPoint).min(3).max(80).refine(points => new Set(points.map(point => point.join(','))).size >= 3, 'Le contour doit contenir trois points distincts.')
const safeLink = z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(800)])

const measurement = z.object({
  kind: z.enum(['ANNUAL', 'ESTIMATED']),
  year,
  vehicles: z.number().int().min(1).max(2_000_000),
  heavyPct: z.number().min(0).max(100).nullable(),
  post: label(),
  source: label(240),
  url: safeLink,
  note: z.string().trim().max(300),
  point: trafficPoint.nullable(),
}).strict()

export const trafficSegmentInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9 -]{0,19}$/, 'Saisissez une référence d’axe, par exemple RR81.'),
  name: label(),
  governorate: label(80),
  roadClass: z.enum(['MOTORWAY', 'NATIONAL', 'REGIONAL', 'URBAN', 'LOCAL']),
  geometry: z.array(path).min(1).max(55),
  geometrySource: label(240),
  measurement: measurement.nullable(),
}).strict()

export const trafficZoneInput = z.object({
  name: label(),
  governorate: label(80),
  zoneType: z.enum(['RESIDENTIAL', 'BUSINESS', 'MIXED', 'OTHER']),
  point: trafficPoint,
  polygon: contour.nullable(),
  segmentIds: z.array(id).max(16).refine(ids => new Set(ids).size === ids.length, 'Retirez les tronçons dupliqués.'),
  density: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH']),
  activity: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH']),
  accessibility: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH']),
  source: label(240),
  observedOn: day.nullable(),
  note: z.string().trim().max(800),
  population: z.object({ value: z.number().int().min(0).max(5_000_000), year, scope: label(), source: label(240) }).strict().nullable(),
}).strict()

export const trafficLinkInput = z.object({
  stationId: id,
  segmentId: id,
  direction: z.enum(['UNKNOWN', 'FORWARD', 'REVERSE', 'BOTH']),
  source: label(240),
  observedOn: day,
  sales: z.object({
    kind: z.enum(['ACTUAL', 'ESTIMATED']),
    litres: z.number().int().min(0).max(1_000_000_000),
    from: day,
    to: day,
    source: label(240),
  }).strict().refine(row => row.from <= row.to, 'La période de vente est invalide.').nullable().optional(),
}).strict()

const version = z.object({ id, version: z.number().int().min(1) })
export const trafficEntry = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('segment'), data: trafficSegmentInput, entry: version.optional() }).strict(),
  z.object({ kind: z.literal('zone'), data: trafficZoneInput, entry: version.optional() }).strict(),
  z.object({ kind: z.literal('link'), data: trafficLinkInput, entry: version.optional() }).strict(),
])

type RecordIdentity = { id: string; version: number; shared: boolean }
export type TrafficSegmentData = z.infer<typeof trafficSegmentInput>
export type TrafficZoneData = z.infer<typeof trafficZoneInput>
export type TrafficLinkData = z.infer<typeof trafficLinkInput>
export type TrafficSegment = TrafficSegmentData & RecordIdentity
export type TrafficZone = TrafficZoneData & RecordIdentity
export type TrafficLink = TrafficLinkData & RecordIdentity
export type TrafficEntry = z.infer<typeof trafficEntry>
export type TrafficStation = Pick<StationDTO, 'id' | 'code' | 'name' | 'brandSlug' | 'brandName' | 'brandColor' | 'status' | 'delegation' | 'roadLinks'> & {
  own: boolean
  governorate: string
  point: TrafficPoint | null
  /** Position à relever : dessinée, jamais mesurée. */
  aRelever: boolean
  services: string[]
  servicesKnown: boolean
  nearest: { name: string; km: number } | null
}
export type TrafficWorkspace = {
  tenantName: string
  governorates: string[]
  segments: TrafficSegment[]
  zones: TrafficZone[]
  stations: TrafficStation[]
  links: TrafficLink[]
  stationsAvailable: boolean
  permissions: { create: boolean; update: boolean; export: boolean; sales: boolean }
}
export const trafficFilters = z.object({
  governorate: z.string().max(80).default(''),
  roadClass: z.enum(['', 'MOTORWAY', 'NATIONAL', 'REGIONAL', 'URBAN', 'LOCAL']).default(''),
  segmentId: id.or(z.literal('')).default(''),
  brand: z.string().max(80).default(''),
  query: z.string().trim().max(100).default(''),
})
export type TrafficFilters = z.infer<typeof trafficFilters>

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const trafficNumber = (number: number) => number.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
export const trafficDistance = (a: TrafficPoint, b: TrafficPoint) => haversineKm(a[1], a[0], b[1], b[0])
export const isServiceStation = (station: TrafficStation) => station.status !== 'CLOSED' && station.status !== 'PROJECT'

export function postBand(segment: TrafficSegment): TrafficPoint[][] {
  const point = segment.measurement?.point
  if (!point) return []
  const [lng, lat] = point
  const scale = Math.cos(lat * Math.PI / 180) * 111
  const bands: TrafficPoint[][] = []
  for (const line of segment.geometry) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]
    const x = (a[0] - lng) * scale, y = (a[1] - lat) * 111
    const dx = (b[0] - a[0]) * scale, dy = (b[1] - a[1]) * 111
    const lengthSquared = dx * dx + dy * dy
    if (!lengthSquared) continue
    const projection = x * dx + y * dy
    const discriminant = projection * projection - lengthSquared * (x * x + y * y - .36)
    if (discriminant <= 0) continue
    const delta = Math.sqrt(discriminant)
    const from = Math.max(0, (-projection - delta) / lengthSquared)
    const to = Math.min(1, (-projection + delta) / lengthSquared)
    if (to > from) bands.push([from, to].map(t => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]))
  }
  return bands
}

export function volumeWidth(vehicles: number) {
  return vehicles < 5_000 ? 5 : vehicles < 15_000 ? 8 : vehicles < 30_000 ? 11 : 14
}

export function trafficStroke(vehicles: number, heavyPct?: number | null) {
  if (heavyPct === undefined) return vehicles < 5_000 ? '#58bab0' : vehicles < 15_000 ? '#8ccf74' : vehicles < 30_000 ? '#e8b255' : '#d57b64'
  if (heavyPct === null) return '#a0aeb0'
  return heavyPct < 5 ? '#58bab0' : heavyPct < 15 ? '#e8b255' : '#d57b64'
}

export function selectTraffic(workspace: TrafficWorkspace, filters: TrafficFilters) {
  const needle = normalize(filters.query)
  const match = (text: string) => !needle || normalize(text).includes(needle)
  const governorate = (value: string) => !filters.governorate || value === filters.governorate
  const stationMatches = (row: TrafficStation) => match([row.name, row.code, row.brandName, row.delegation, ...(row.roadLinks ?? []).map(link => link.code)].join(' '))
  const stationTextIds = new Set(workspace.stations.filter(row => governorate(row.governorate) && stationMatches(row)).map(row => row.id))
  const matchingStationSegments = new Set(workspace.links.filter(link => stationTextIds.has(link.stationId)).map(link => link.segmentId))
  const matchingZoneSegments = new Set(workspace.zones.filter(row => governorate(row.governorate) && match(row.name + ' ' + row.note)).flatMap(row => row.segmentIds))
  const segments = workspace.segments.filter(row =>
    governorate(row.governorate) && (!filters.roadClass || row.roadClass === filters.roadClass) &&
    (!filters.segmentId || row.id === filters.segmentId) &&
    (match(row.code + ' ' + row.name) || matchingStationSegments.has(row.id) || matchingZoneSegments.has(row.id)))
  const ids = new Set(segments.map(row => row.id))
  const byStation = new Map<string, TrafficLink[]>()
  for (const link of workspace.links) {
    if (ids.has(link.segmentId)) byStation.set(link.stationId, [...(byStation.get(link.stationId) ?? []), link])
  }
  const roadFiltered = Boolean(filters.roadClass || filters.segmentId)
  const stations = workspace.stations.filter(row =>
    governorate(row.governorate) && (!filters.brand || (row.brandSlug ?? 'unknown') === filters.brand) &&
    (!roadFiltered || byStation.has(row.id)) && (stationTextIds.has(row.id) || byStation.has(row.id)))
  const stationIds = new Set(stations.map(row => row.id))
  const links = workspace.links.filter(link => ids.has(link.segmentId) && stationIds.has(link.stationId))
  const zones = workspace.zones.filter(row => governorate(row.governorate) && (!roadFiltered || row.segmentIds.some(id => ids.has(id))) &&
    (match(row.name + ' ' + row.note) || row.segmentIds.some(id => ids.has(id))))
  return { segments, stations, zones, links }
}
export type TrafficSelection = ReturnType<typeof selectTraffic>

export function trafficIndicators(selection: TrafficSelection) {
  const stationIds = new Set(selection.stations.filter(isServiceStation).map(station => station.id))
  const linkedBySegment = new Map<string, Set<string>>()
  for (const link of selection.links) {
    if (!stationIds.has(link.stationId)) continue
    const linked = linkedBySegment.get(link.segmentId) ?? new Set<string>()
    linked.add(link.stationId)
    linkedBySegment.set(link.segmentId, linked)
  }
  const segments = selection.segments.map(segment => {
    const linked = linkedBySegment.get(segment.id) ?? new Set<string>()
    const ratio = linked.size && segment.measurement?.kind === 'ANNUAL' ? segment.measurement.vehicles / linked.size : null
    return { segment, linked, ratio }
  })
  const bySegment = new Map(segments.map(entry => [entry.segment.id, entry]))
  const zones = selection.zones.map(zone => {
    const bordering = zone.segmentIds.flatMap(id => {
      const entry = bySegment.get(id)
      return entry ? [entry] : []
    })
    const stations = new Set(bordering.flatMap(entry => [...entry.linked]))
    const measured = bordering.filter(entry => entry.segment.measurement?.kind === 'ANNUAL')
    const qualified = zone.density !== 'UNKNOWN' && zone.activity !== 'UNKNOWN' && zone.accessibility !== 'UNKNOWN'
    const status = !qualified || !measured.length ? 'À documenter'
      : (zone.density === 'HIGH' || zone.activity === 'HIGH') && ['MEDIUM', 'HIGH'].includes(zone.accessibility) && stations.size <= 1
        ? 'À étudier sur le terrain' : 'Critères documentés'
    return { zone, bordering, measured, stations, status }
  })
  return { segments, zones }
}
