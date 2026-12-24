import { LOUAGE_WAVE, LOUAGE_WAVE_REVIEW } from './louage-delivery'

/** User delivery corrected on 2026-11-18. Coordinates are latitude, longitude.
 * Supplied coordinates are preserved without claiming independent verification.
 */
export type LouageTerminus = { id: string; name: string; governorate: string; lat: number; lng: number }
export type LouageStation = LouageTerminus & {
  setting: 'URBAN' | 'RURAL'
  delegation?: string
  source: string
  receivedOn: string
  sourceDate?: string
  coordinateStatus: 'SUPPLIED' | 'DUPLICATE_TO_REVIEW' | 'ADMIN_REVIEW'
  issues?: string[]
}
const source = 'Livraison utilisateur corrigée · 18/11/2026'
const receivedOn = '2026-11-18'
export const LOUAGE_STATIONS: readonly LouageStation[] = [
  { id: 'GL-BAB-ALIOUA', name: 'Tunis · Bab Alioua', governorate: 'Tunis', lat: 36.788956, lng: 10.181800, setting: 'URBAN', source, receivedOn, coordinateStatus: 'SUPPLIED' },
  { id: 'GL-MONCEF-BEY', name: 'Tunis · Moncef Bey', governorate: 'Tunis', lat: 36.791483, lng: 10.186917, setting: 'URBAN', source, receivedOn, coordinateStatus: 'SUPPLIED' },
  { id: 'GL-BAB-SAADOUN', name: 'Tunis · Bab Saadoun', governorate: 'Tunis', lat: 36.810153, lng: 10.154296, setting: 'URBAN', source, receivedOn, coordinateStatus: 'SUPPLIED' },
  { id: 'GL-SOUSSE', name: 'Sousse', governorate: 'Sousse', lat: 35.809485, lng: 10.636622, setting: 'URBAN', source, receivedOn, coordinateStatus: 'SUPPLIED' },
  { id: 'GL-KAIROUAN', name: 'Kairouan', governorate: 'Kairouan', lat: 35.679157, lng: 10.088357, setting: 'URBAN', source, receivedOn, coordinateStatus: 'SUPPLIED' },
]
export const LOUAGE_STATION_CATALOG: readonly LouageStation[] = [...LOUAGE_STATIONS, ...LOUAGE_WAVE_REVIEW.map(row => ({
  id: row.station.id, name: row.station.name, lat: row.station.lat, lng: row.station.lng,
  governorate: row.station.governorate, delegation: row.station.delegation,
  setting: row.station.setting === 'RURAL' ? 'RURAL' as const : 'URBAN' as const,
  source: `OSM déclaré du ${LOUAGE_WAVE.declaredSourceDate.split('-').reverse().join('/')} · reçu le ${LOUAGE_WAVE.receivedOn.split('-').reverse().join('/')}`,
  sourceDate: LOUAGE_WAVE.declaredSourceDate, receivedOn: LOUAGE_WAVE.receivedOn, coordinateStatus: row.mapEligible ? 'SUPPLIED' as const : 'ADMIN_REVIEW' as const, issues: row.issues,
}))]
export const LOUAGE_MAP_STATIONS = LOUAGE_STATION_CATALOG.filter(station => station.coordinateStatus !== 'ADMIN_REVIEW')
export function groupLouageStations(stations: readonly LouageStation[]) {
  const groups = new Map<string, { key: string; lat: number; lng: number; stations: LouageStation[] }>()
  for (const station of stations) {
    const key = `${station.lat}:${station.lng}`
    const group = groups.get(key) ?? { key, lat: station.lat, lng: station.lng, stations: [] }
    group.stations.push(station)
    groups.set(key, group)
  }
  return [...groups.values()]
}
