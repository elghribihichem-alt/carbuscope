import type { LouageLine, LouageTerminus } from './louages'
import type { PlaybackPlan, PlaybackPoint } from './louage-playback'
import { playbackDistance } from './louage-playback'
import type { StationDTO } from './types'
import { locatableStation } from './radar-territories'

export type NetworkProfile = 'normal' | 'weekend' | 'aid' | 'ramadan' | 'vacances' | 'marche'
export const NETWORK_PROFILES: Record<NetworkProfile, string> = { normal: 'Journée normale', weekend: 'Week-end', aid: 'Aïd', ramadan: 'Ramadan', vacances: 'Vacances', marche: 'Jour de marché' }
export type NetworkLine = LouageLine & { geometry: PlaybackPlan | null; distanceKind: 'HYPOTHESIS' | 'PARTIAL' }
export type NetworkOps = { fleet: string; outward: string; inward: string }
export type NetworkModelInput = Pick<NetworkState, 'speed' | 'consumption' | 'dwell' | 'opening' | 'closing' | 'profile' | 'selectedIds' | 'ops'>
export type NetworkState = {
  minute: number; running: boolean; acceleration: number; profile: NetworkProfile
  speed: string; consumption: string; dwell: string; opening: string; closing: string; radius: string
  selectedIds: string[] | null; ops: Record<string, NetworkOps>; basis: 'corridor' | 'gares'
  brand: string; fuelStatus: string; showFuel: boolean; showGares: boolean; filtersOpen: boolean; drawerOpen: boolean
}
export const defaultNetworkState = (): NetworkState => ({ minute: 480, running: false, acceleration: 1800, profile: 'normal', speed: '80', consumption: '9.9', dwell: '10', opening: '6', closing: '22', radius: '1', selectedIds: null, ops: {}, basis: 'corridor', brand: '', fuelStatus: '', showFuel: true, showGares: true, filtersOpen: true, drawerOpen: true })
export type NetworkTrip = { id: string; vehicleId: string; lineId: string; direction: 'outward' | 'inward'; departure: number; arrival: number; distanceKm: number; origin: LouageTerminus; destination: LouageTerminus }
export type NetworkSchedule = { trips: NetworkTrip[]; lines: { line: NetworkLine; issues: string[]; fleet: number; expectedTrips: number; duration: number | null }[]; issues: string[]; consumption: number | null; partial: boolean }
export type NetworkHit = { stationId: string; lineId: string; distanceMetres: number; fraction: number }
const numeric = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null
const between = (value: number | null, low: number, high: number): value is number => value !== null && value >= low && value <= high
export const networkOps = (line: NetworkLine, state: Pick<NetworkState, 'ops'>): NetworkOps => state.ops[line.id] ?? { fleet: String(line.fleet), outward: String(line.outward), inward: String(line.inward) }

/** Illustrative distribution of each vehicle's first departure, not observed demand.
 * Changing occasion never multiplies the fleet or the number of rotations. */
function profileWeight(profile: NetworkProfile, hour: number): number {
  if (profile === 'weekend') return hour >= 10 && hour < 20 ? 1.8 : .5
  if (profile === 'aid') return hour >= 6 && hour < 11 || hour >= 16 && hour < 23 ? 2.2 : .6
  if (profile === 'ramadan') return hour >= 11 && hour < 16 || hour >= 19 ? 1.8 : .5
  if (profile === 'vacances') return hour >= 8 && hour < 12 || hour >= 16 && hour < 21 ? 1.6 : .7
  if (profile === 'marche') return hour >= 5 && hour < 10 ? 2.5 : hour >= 12 && hour < 16 ? 1.5 : .4
  return hour >= 7 && hour < 10 || hour >= 17 && hour < 20 ? 1.8 : .8
}
function departureAt(quantile: number, from: number, to: number, profile: NetworkProfile): number {
  if (to <= from) return from
  const intervals = Array.from({ length: 24 }, (_, hour) => ({ from: Math.max(from, hour * 60), to: Math.min(to, (hour + 1) * 60), weight: profileWeight(profile, hour) })).filter(row => row.to > row.from)
  let target = quantile * intervals.reduce((sum, row) => sum + (row.to - row.from) * row.weight, 0)
  for (const interval of intervals) { const size = (interval.to - interval.from) * interval.weight; if (target <= size) return interval.from + target / interval.weight; target -= size }
  return to
}

/** Anonymous vehicles are dedicated to a line in this scenario. Chained legs
 * alternate direction and cannot overlap for the same vehicle. */
export function buildNetworkSchedule(lines: NetworkLine[], state: NetworkModelInput): NetworkSchedule {
  const speed = numeric(state.speed), dwell = numeric(state.dwell), opening = numeric(state.opening), closing = numeric(state.closing), consumptionValue = numeric(state.consumption)
  const consumption = between(consumptionValue, .1, 50) ? consumptionValue : null
  const issues: string[] = []
  if (!between(speed, 50, 110)) issues.push('Vitesse hypothétique attendue entre 50 et 110 km/h.')
  if (!between(dwell, 0, 180)) issues.push('Temps entre trajets attendu entre 0 et 180 minutes.')
  if (!between(opening, 0, 23) || !between(closing, 1, 24) || closing <= opening) issues.push('La plage de service doit être comprise entre 00 h et 24 h, avec une fin après le début.')
  const selected = lines.filter(line => state.selectedIds === null || state.selectedIds.includes(line.id))
  let eventCount = 0
  const reports: NetworkSchedule['lines'] = selected.map(line => {
    const ops = networkOps(line, state), fleet = numeric(ops.fleet), outward = numeric(ops.outward), inward = numeric(ops.inward), problems: string[] = []
    if (!between(fleet, 0, 2000) || !Number.isInteger(fleet)) problems.push('Effectif entier requis, de 0 à 2 000 véhicules.')
    if (!between(outward, 0, 24) || !between(inward, 0, 24) || !Number.isInteger(outward) || !Number.isInteger(inward) || outward + inward === 0) problems.push('Allers et retours entiers requis, de 0 à 24, avec au moins un trajet.')
    else if (Math.abs(outward - inward) > 1) problems.push('Allers et retours incompatibles sans repositionnements supplémentaires : écart maximal de 1 par véhicule.')
    if (!Number.isFinite(line.distanceKm) || line.distanceKm <= 0) problems.push('Distance disponible ou hypothétique à renseigner.')
    if (line.distanceKind === 'PARTIAL' && !line.geometry) problems.push('Tracé fourni en cours de chargement ou indisponible.')
    const duration = !issues.length && speed !== null && Number.isFinite(line.distanceKm) && line.distanceKm > 0 ? line.distanceKm / speed * 60 : null
    if (duration !== null && outward !== null && inward !== null && dwell !== null && closing !== null && opening !== null) {
      const chain = (outward + inward) * duration + Math.max(0, outward + inward - 1) * dwell
      if (chain > (closing - opening) * 60 + 1e-8) problems.push('Ces rotations ne tiennent pas dans la plage de service avec la vitesse et le temps d’arrêt choisis.')
    }
    const expectedTrips = fleet !== null && outward !== null && inward !== null && Number.isSafeInteger(fleet * (outward + inward)) ? fleet * (outward + inward) : 0
    if (!problems.length && !issues.length) { if (eventCount + expectedTrips > 50000) problems.push('Scénario limité à 50 000 trajets pour cette première version.'); else eventCount += expectedTrips }
    return { line, issues: problems, fleet: fleet ?? 0, expectedTrips, duration }
  })
  const trips: NetworkTrip[] = []
  if (!issues.length && opening !== null && closing !== null && dwell !== null) for (const report of reports) {
    if (report.issues.length || report.duration === null) continue
    const line = report.line, ops = networkOps(line, state), outward = Number(ops.outward), inward = Number(ops.inward), count = outward + inward
    const duration = report.duration, chainDuration = count * duration + (count - 1) * dwell
    for (let vehicle = 0; vehicle < report.fleet; vehicle++) {
      const first = departureAt((vehicle + .5) / report.fleet, opening * 60, closing * 60 - chainDuration, state.profile)
      const startsOutward = outward >= inward
      for (let leg = 0; leg < count; leg++) {
        const isOutward = leg % 2 === 0 ? startsOutward : !startsOutward, departure = first + leg * (duration + dwell)
        trips.push({ id: `${line.id}:${vehicle}:${leg}`, vehicleId: `${line.id}:${vehicle}`, lineId: line.id, direction: isOutward ? 'outward' : 'inward', departure, arrival: departure + duration, distanceKm: line.distanceKm, origin: isOutward ? line.origin : line.destination, destination: isOutward ? line.destination : line.origin })
      }
    }
  }
  trips.sort((a, b) => a.departure - b.departure || a.id.localeCompare(b.id))
  return { trips, lines: reports, issues, consumption, partial: reports.some(report => report.line.distanceKind === 'PARTIAL' || report.issues.length > 0) || issues.length > 0 }
}

export const tripProgress = (trip: NetworkTrip, minute: number) => Math.max(0, Math.min(1, (minute - trip.departure) / (trip.arrival - trip.departure)))
export function networkAt(schedule: NetworkSchedule, minute: number) {
  const time = Number.isFinite(minute) ? Math.max(0, Math.min(1440, minute)) : 0, gares = new Set<string>(), vehicles = new Set<string>()
  let started = 0, completed = 0, active = 0, km = 0
  for (const trip of schedule.trips) {
    if (time < trip.departure) continue
    started++; vehicles.add(trip.vehicleId); gares.add(trip.origin.id)
    if (time >= trip.arrival) { completed++; gares.add(trip.destination.id) } else active++
    km += trip.distanceKm * tripProgress(trip, time)
  }
  return { minute: time, started, completed, active, km, litres: schedule.consumption === null ? null : km * schedule.consumption / 100, gares: [...gares], vehicles: vehicles.size }
}
export function networkHours(schedule: NetworkSchedule) {
  return Array.from({ length: 24 }, (_, hour) => {
    const before = networkAt(schedule, hour * 60), after = networkAt(schedule, (hour + 1) * 60)
    return { hour, departures: schedule.trips.filter(trip => trip.departure >= hour * 60 && trip.departure < (hour + 1) * 60).length, km: after.km - before.km, litres: before.litres === null || after.litres === null ? null : after.litres - before.litres }
  })
}

function distanceToSegment(point: PlaybackPoint, a: PlaybackPoint, b: PlaybackPoint) {
  const x = (longitude: number) => (longitude - point[0]) * Math.PI / 180 * 6371008.8 * Math.cos(point[1] * Math.PI / 180)
  const y = (latitude: number) => (latitude - point[1]) * Math.PI / 180 * 6371008.8
  const ax = x(a[0]), ay = y(a[1]), dx = x(b[0]) - ax, dy = y(b[1]) - ay
  const fraction = dx * dx + dy * dy > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0
  return { metres: Math.hypot(ax + dx * fraction, ay + dy * fraction), fraction }
}
/** Nearest approach on supplied portions only. Gaps and schematic O-D links
 * cannot produce corridor contacts. Each station has at most one hit per line. */
export function networkProximity(lines: NetworkLine[], stations: StationDTO[], radius: number, basis: 'corridor' | 'gares'): NetworkHit[] {
  if (!Number.isFinite(radius) || radius < 50 || radius > 10000) return []
  const hits: NetworkHit[] = []
  for (const station of stations.filter(locatableStation)) for (const line of lines) {
    const point: PlaybackPoint = [station.lng, station.lat]
    let nearest = Infinity, fraction = 0
    if (basis === 'gares') {
      const origin = playbackDistance(point, [line.origin.lng, line.origin.lat]), destination = playbackDistance(point, [line.destination.lng, line.destination.lat])
      nearest = Math.min(origin, destination); fraction = origin <= destination ? 0 : 1
    } else if (line.geometry) for (const step of line.geometry.steps) {
      if (step.gap) continue
      const projection = distanceToSegment(point, step.from, step.to)
      if (projection.metres < nearest) { nearest = projection.metres; fraction = (step.beforeMetres + step.metres * projection.fraction) / line.geometry.sourceMetres }
    }
    if (nearest <= radius) hits.push({ stationId: station.id, lineId: line.id, distanceMetres: nearest, fraction })
  }
  return hits
}
export function networkContacts(schedule: NetworkSchedule, hits: NetworkHit[], minute: number) {
  const byLine = new Map<string, NetworkTrip[]>()
  for (const trip of schedule.trips) { const values = byLine.get(trip.lineId) ?? []; values.push(trip); byLine.set(trip.lineId, values) }
  const result = new Map<string, { stationId: string; passages: number; lineIds: Set<string>; distanceMetres: number }>()
  for (const hit of hits) {
    const passages = (byLine.get(hit.lineId) ?? []).filter(trip => minute >= trip.departure + (trip.arrival - trip.departure) * (trip.direction === 'outward' ? hit.fraction : 1 - hit.fraction)).length
    if (!passages) continue
    const value = result.get(hit.stationId) ?? { stationId: hit.stationId, passages: 0, lineIds: new Set<string>(), distanceMetres: Infinity }
    value.passages += passages; value.lineIds.add(hit.lineId); value.distanceMetres = Math.min(value.distanceMetres, hit.distanceMetres); result.set(hit.stationId, value)
  }
  return [...result.values()]
}

/** A representative point, hidden around missing geometry. Schematics remain
 * explicitly O-D symbols; no intermediate road geometry is invented. */
export function networkPosition(line: NetworkLine, fraction: number): PlaybackPoint | null {
  const f = Math.max(0, Math.min(1, fraction))
  if (!line.geometry) return [line.origin.lng + (line.destination.lng - line.origin.lng) * f, line.origin.lat + (line.destination.lat - line.origin.lat) * f]
  const distance = f * line.geometry.sourceMetres
  if (line.geometry.steps.some(step => step.gap && Math.abs(step.beforeMetres - distance) < 20)) return null
  const step = line.geometry.steps.find(step => !step.gap && step.beforeMetres + step.metres >= distance) ?? line.geometry.steps.filter(step => !step.gap).at(-1)
  if (!step) return null
  const t = Math.max(0, Math.min(1, (distance - step.beforeMetres) / step.metres))
  return [step.from[0] + (step.to[0] - step.from[0]) * t, step.from[1] + (step.to[1] - step.from[1]) * t]
}
