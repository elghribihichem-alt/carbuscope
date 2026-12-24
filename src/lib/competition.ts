import { z } from 'zod'
import type { StationDTO } from './types'
import { haversineKm } from './geo'
import { positionPrecise } from './proximite-stations'
import { stationFieldKnown, stationServiceKnown } from './station-source'
import { NETWORK_BRANDS, DEFAULT_FILTERS, filterStations, type DistrictReference } from './station-statistics'
import { codeGouvStation, nomDelegStation, nomGouvStation } from './territoire/station'

export { NETWORK_BRANDS }
export const competitionFiltersSchema = z.object({
  search: z.string().max(200), district: z.string().max(80), governorate: z.string().max(100), delegation: z.string().max(150),
  status: z.enum(['operating', 'all', 'ACTIVE', 'RENOVATION', 'PROJECT', 'CLOSED', 'UNKNOWN', 'BRAND_CHANGE']),
  category: z.enum(['all', 'unrated', 'A', 'B', 'C', 'D']), service: z.string().max(80), road: z.string().max(30),
  rivals: z.array(z.enum(['agil', 'shell', 'ola', 'staroil', 'totalenergies'])).max(5),
  radius: z.number().finite().min(.5).max(50),
  reference: z.enum(['own', 'agil', 'shell', 'ola', 'staroil', 'totalenergies']),
}).strict()
export type CompetitionFilters = z.infer<typeof competitionFiltersSchema>
export const defaultCompetitionFilters = (): CompetitionFilters => ({ search: '', district: 'all', governorate: 'all', delegation: 'all', status: 'operating', category: 'all', service: 'all', road: 'all', rivals: Object.keys(NETWORK_BRANDS) as CompetitionFilters['rivals'], radius: 5, reference: 'own' })
export const comparisonBrand = (f: CompetitionFilters, own: string) => f.reference === 'own' ? own : f.reference
export type CompetitionReference = { stations: StationDTO[]; ownBrand: string; districts: DistrictReference[]; loadedAt: string; version: string; restricted: boolean; scopeLabel: string }
export type ProximityRow = { station: StationDTO; nearest: StationDTO | null; distanceKm: number | null; count: number | null; reason: 'LOCATED' | 'UNLOCATED' | 'NO_CANDIDATE'; rivalServices: string[]; ownServices: string[] }
export type CompetitionResult = ReturnType<typeof analyzeCompetition>
export function competitionTargets(row: ProximityRow, stations: StationDTO[], radius: number) {
  if (!positionPrecise(row.station)) return []
  return stations.filter(s => s.brandSlug !== row.station.brandSlug && positionPrecise(s))
    .map(station => ({ station, distance: haversineKm(row.station.lat, row.station.lng, station.lat, station.lng) }))
    .filter(row => row.distance <= radius).sort((a, b) => a.distance - b.distance || a.station.id.localeCompare(b.station.id)).slice(0, 6).map(row => row.station)
}
/** Station dessinable sur la carte. Pour mesurer une distance : positionPrecise, qui écarte les positions à relever. */
export function competitionLocated(s: StationDTO) {
  return stationFieldKnown(s, 'lat') && stationFieldKnown(s, 'lng') && Number.isFinite(s.lat) && Number.isFinite(s.lng) && s.lat >= 30 && s.lat <= 38 && s.lng >= 7 && s.lng <= 13
}
export function selectCompetitionStations(input: StationDTO[], f: CompetitionFilters, own: string, districts: DistrictReference[]) {
  const anchor = comparisonBrand(f, own)
  return filterStations(input, { ...DEFAULT_FILTERS, ...f, status: 'all', scope: 'all' }, own, districts)
    .filter(s => s.brandSlug && Object.hasOwn(NETWORK_BRANDS, s.brandSlug) && (s.brandSlug === anchor || f.rivals.includes(s.brandSlug as CompetitionFilters['rivals'][number])))
    .filter(s => f.status === 'all' || (f.status === 'operating' ? !stationFieldKnown(s, 'status') || !['CLOSED', 'PROJECT', 'BRAND_CHANGE'].includes(s.status) : f.status === 'UNKNOWN' ? s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status') : stationFieldKnown(s, 'status') && s.status === f.status))
}
const services = ['boutique', 'lavage', 'gonflage', 'toilettes', 'vidange', 'atm', 'cafe', 'atelier', 'recharge']
export function servicePresent(s: StationDTO, slug: string) { return s.services.includes(slug) || s.source?.serviceKnowledge?.[slug] === true }
function serviceCount(rows: StationDTO[], slug: string) {
  const known = rows.filter(s => stationServiceKnown(s, slug))
  const present = known.filter(s => servicePresent(s, slug)).length
  return { present, known: known.length, total: rows.length, pct: known.length ? 100 * present / known.length : null }
}
export function analyzeCompetition(input: StationDTO[], own: string, radius: number) {
  const stations = [...new Map(input.filter(s => s.brandSlug && Object.hasOwn(NETWORK_BRANDS, s.brandSlug)).map(s => [s.id, s])).values()]
  const mine = stations.filter(s => s.brandSlug === own), rivals = stations.filter(s => s.brandSlug !== own)
  const locatedRivals = rivals.filter(positionPrecise), touched = new Set<string>()
  const proximity: ProximityRow[] = mine.map(station => {
    if (!positionPrecise(station)) return { station, nearest: null, distanceKm: null, count: null, reason: 'UNLOCATED', rivalServices: [], ownServices: [] }
    if (!locatedRivals.length) return { station, nearest: null, distanceKm: null, count: null, reason: 'NO_CANDIDATE', rivalServices: [], ownServices: [] }
    let nearest: StationDTO | null = null, distanceKm = Infinity, count = 0
    for (const rival of locatedRivals) {
      const km = haversineKm(station.lat, station.lng, rival.lat, rival.lng)
      if (km <= radius) { count++; touched.add(rival.id) }
      if (km < distanceKm || km === distanceKm && rival.id < (nearest?.id ?? '')) { nearest = rival; distanceKm = km }
    }
    const compared = nearest!
    return { station, nearest, distanceKm, count, reason: 'LOCATED',
      rivalServices: services.filter(slug => servicePresent(compared, slug) && stationServiceKnown(station, slug) && !servicePresent(station, slug)),
      ownServices: services.filter(slug => servicePresent(station, slug) && stationServiceKnown(compared, slug) && !servicePresent(compared, slug)),
    }
  })
  const calculable = proximity.filter(row => row.count !== null)
  const brands = Object.entries(NETWORK_BRANDS).map(([slug, name]) => {
    const rows = stations.filter(s => s.brandSlug === slug)
    return { slug, name, count: rows.length, share: stations.length ? rows.length * 100 / stations.length : null, active: rows.filter(s => s.status === 'ACTIVE' && stationFieldKnown(s, 'status')).length, statusKnown: rows.filter(s => s.status !== 'UNKNOWN' && stationFieldKnown(s, 'status')).length, located: rows.filter(competitionLocated).length }
  }).sort((a, b) => Number(b.slug === own) - Number(a.slug === own) || b.count - a.count || a.name.localeCompare(b.name, 'fr'))
  const territory = new Map<string, { code: string | null; name: string; mine: number; rivals: number }>()
  for (const s of stations) {
    // Regroupement par code, libellé au nom de l'enseigne (R4c).
    const code = codeGouvStation(s), name = nomGouvStation(s).trim() || 'Non renseigné', key = code ?? name
    const row = territory.get(key) ?? { code, name, mine: 0, rivals: 0 }
    if (s.brandSlug === own) row.mine++; else row.rivals++
    territory.set(key, row)
  }
  return { total: stations.length, mine: mine.length, rivals: rivals.length, locatedMine: mine.filter(positionPrecise).length, locatedRivals: locatedRivals.length,
    unknownStatus: stations.filter(s => s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status')).length,
    missingPositions: stations.filter(s => !positionPrecise(s)).length, distinctNearby: calculable.length ? touched.size : null,
    calculable: calculable.length, averageNearby: calculable.length ? calculable.reduce((sum, row) => sum + row.count!, 0) / calculable.length : null,
    proximity, brands, territories: [...territory.values()].sort((a, b) => b.mine + b.rivals - a.mine - a.rivals || a.name.localeCompare(b.name, 'fr')),
    services: services.map(slug => { const mine = serviceCount(stations.filter(s => s.brandSlug === own), slug), competitors = serviceCount(rivals, slug); return { slug, mine, rivals: competitors, gap: mine.pct === null || competitors.pct === null ? null : mine.pct - competitors.pct } }),
  }
}

export function competitionCsv(result: CompetitionResult, radius = 5) {
  const cell = (value: unknown) => { const text = String(value ?? ''); return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"' }
  const rows: unknown[][] = [['Code station', 'Station du réseau de référence', 'Enseigne de référence', 'Gouvernorat', 'Délégation', 'Code gouvernorat', 'Code délégation', 'Concurrent le plus proche du résultat filtré', 'Enseigne concurrente', 'Distance à vol d’oiseau (km)', `Concurrents dans le rayon de ${radius} km`, 'État du calcul', 'Source référence', 'Date livraison référence']]
  for (const row of result.proximity) rows.push([row.station.code, row.station.name, row.station.brandName, nomGouvStation(row.station), nomDelegStation(row.station), row.station.governorateCode, row.station.delegationCode, row.nearest?.name, row.nearest?.brandName, row.distanceKm === null ? '' : row.distanceKm.toFixed(3), row.count, row.reason === 'LOCATED' ? 'Calculable' : row.reason === 'UNLOCATED' ? 'Position à relever' : 'Aucun candidat géolocalisé dans la sélection', row.station.source?.provider, row.station.source?.deliveryDate])
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n')
}
