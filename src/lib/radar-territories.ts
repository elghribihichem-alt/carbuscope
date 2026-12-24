import type { StationDTO } from './types'
import { stationFieldKnown } from './station-source'
import { cleGouvernorat } from './territoire/gouvernorats'
import { cleGouvStation, nomGouvStation } from './territoire/station'

/** Texte de recherche : sans accents ni majuscules. Ne sert jamais de clé de territoire (voir cleGouvernorat). */
export const texteRecherche = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr')
export type TerritoryDistrict = { name: string; governorates: string[] }
/** Un gouvernorat du référentiel : le code sert de clé, `nom` est le nom choisi par l'enseigne. */
export type TerritoryRef = { name: string; nom?: string | null; governorateCode?: string | null }
export type TerritoryRow = {
  key: string; name: string; district: string | null; stations: StationDTO[]
  own: number; others: number; active: number; unknown: number; located: number; fieldVerified: number
}
export type TerritoryFilters = { search: string; district: string; governorate: string; presence: string; status: string }
export const EMPTY_TERRITORY_FILTERS: TerritoryFilters = { search: '', district: '', governorate: '', presence: '', status: '' }

// A display envelope only: passing this check never certifies a ground position.
export const locatableStation = (station: Pick<StationDTO, 'lat' | 'lng'>) => Number.isFinite(station.lat) && Number.isFinite(station.lng) && station.lat >= 30 && station.lat <= 37.8 && station.lng >= 7.3 && station.lng <= 12.1

export function territoryRows(governorats: TerritoryRef[], stations: StationDTO[], districts: TerritoryDistrict[], brandSlug: string): TerritoryRow[] {
  const groups = new Map<string, { name: string; stations: StationDTO[] }>()
  for (const g of governorats) groups.set(g.governorateCode ?? cleGouvernorat(g.name), { name: g.nom || g.name, stations: [] })
  for (const station of stations) {
    const name = nomGouvStation(station).trim() || 'Non renseigné', key = cleGouvStation(station)
    if (!groups.has(key)) groups.set(key, { name, stations: [] })
    groups.get(key)!.stations.push(station)
  }
  return [...groups].map(([key, group]) => ({
    key, ...group,
    district: districts.find(district => district.governorates.some(name => cleGouvernorat(name) === key))?.name ?? null,
    own: group.stations.filter(station => station.brandSlug === brandSlug).length,
    others: group.stations.filter(station => station.brandSlug !== brandSlug).length,
    active: group.stations.filter(station => station.status === 'ACTIVE' && stationFieldKnown(station, 'status')).length,
    unknown: group.stations.filter(station => station.status === 'UNKNOWN' || !stationFieldKnown(station, 'status')).length,
    located: group.stations.filter(locatableStation).length,
    fieldVerified: group.stations.filter(station => station.source?.fieldVerified === true).length,
  })).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

export function filterTerritories(rows: TerritoryRow[], filters: TerritoryFilters): TerritoryRow[] {
  const query = texteRecherche(filters.search)
  return rows.filter(row => (!query || texteRecherche(`${row.name} ${row.district ?? ''}`).includes(query))
    && (!filters.district || row.district === filters.district)
    && (!filters.governorate || row.key === filters.governorate)
    && (!filters.presence || (filters.presence === 'own' ? row.own > 0 : filters.presence === 'absent' ? row.own === 0 : row.stations.length === 0)))
}

export const statusMatches = (station: StationDTO, status: string) => !status || (status === 'UNKNOWN' ? station.status === 'UNKNOWN' || !stationFieldKnown(station, 'status') : station.status === status && stationFieldKnown(station, 'status'))
