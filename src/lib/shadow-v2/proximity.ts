import { haversineKm } from '../geo'
import type { ShadowObservation } from './contracts'

type Position = { id: string; lat: number; lng: number }

/** Direct distances within the selected radius, using effective tenant positions. */
export function shadowNeighbours<T extends Position>(origin: Position, candidates: readonly T[], radiusKm: number): { item: T; distanceKm: number }[] {
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) return []
  return candidates.map(item => ({ item, distanceKm: haversineKm(origin.lat, origin.lng, item.lat, item.lng) }))
    .filter(row => Number.isFinite(row.distanceKm) && row.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.item.id.localeCompare(b.item.id))
}

export function shadowDistanceLabel(distanceKm: number): string {
  return distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`
}

export function shadowObservationMatches(observation: ShadowObservation, status: string, activity: string, from: string, to: string): boolean {
  const time = new Date(observation.values.observedAt).getTime()
  const end = to ? new Date(`${to}T00:00:00`) : null
  end?.setDate(end.getDate() + 1)
  return (status === 'ALL' || observation.status === status)
    && (activity === 'ALL' || observation.values.activity === activity)
    && (!from || time >= new Date(`${from}T00:00:00`).getTime())
    && (!end || time < end.getTime())
}
