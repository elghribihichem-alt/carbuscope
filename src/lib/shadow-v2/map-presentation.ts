import { SHADOW_TYPES, STATUS_LABELS, type ObservationStatus, type ShadowObservation, type ShadowSite } from './contracts'
import { DEFAULT_DISTRICT_STYLE, type AdministrativeLevel, type BasemapId, type BoundaryStyle } from '../map-basemaps'
import type { MapLanguage, VectorMapTheme } from '../vector-basemap'

export type ShadowMapColorMode = 'validation' | 'typology'
export type ShadowMapViewport = { center: [number, number]; zoom: number }
export type ShadowMapSettings = {
  basemap: BasemapId
  boundaries: AdministrativeLevel
  coloring: ShadowMapColorMode
  panelOpen: boolean
  legendOpen: boolean
  language: MapLanguage
  vectorTheme: VectorMapTheme
  districtStyle: BoundaryStyle
}
export const DEFAULT_SHADOW_MAP: ShadowMapSettings = {
  basemap: 'blackbaril', boundaries: 'off', coloring: 'validation', panelOpen: true, legendOpen: true,
  language: 'fr', vectorTheme: 'auto', districtStyle: DEFAULT_DISTRICT_STYLE,
}
const statusColors: Record<ObservationStatus, string> = {
  DRAFT: '#64748b', SUBMITTED: '#2563eb', VERIFIED: '#7c3aed',
  CHANGES_REQUESTED: '#b77916', VALIDATED: '#087e76', REJECTED: '#be425c',
}
const typeColors: Record<ShadowSite['type'], string> = {
  BIDONS: '#c05d32', KIOSQUE: '#147d92', GARAGE: '#7860b6',
  EPICERIE: '#588139', CAMION_CITERNE: '#b38a1e', AUTRE: '#687b89',
}
export type ShadowMapCategory = { key: string; label: string; color: string }

/** The map and the register both read the latest dated observation, including a newer draft. */
export function shadowMapCategory(site: ShadowSite, latest: ShadowObservation | undefined, mode: ShadowMapColorMode): ShadowMapCategory {
  if (mode === 'typology') return {
    key: site.type, label: SHADOW_TYPES.find(([id]) => id === site.type)?.[1] ?? 'Autre', color: typeColors[site.type],
  }
  if (!latest) return { key: 'UNDOCUMENTED', label: 'À documenter', color: '#123b53' }
  return { key: latest.status, label: STATUS_LABELS[latest.status], color: statusColors[latest.status] }
}

/** Counts partition the filtered points; administrative warnings are counted separately. */
export function shadowMapLegend(sites: ShadowSite[], latest: ReadonlyMap<string, ShadowObservation>, mode: ShadowMapColorMode) {
  const categories = new Map<string, ShadowMapCategory & { count: number }>()
  for (const site of sites) {
    const category = shadowMapCategory(site, latest.get(site.id), mode)
    const existing = categories.get(category.key)
    categories.set(category.key, { ...category, count: (existing?.count ?? 0) + 1 })
  }
  const order = mode === 'typology' ? SHADOW_TYPES.map(([id]) => id) : ['UNDOCUMENTED', ...Object.keys(STATUS_LABELS)]
  return order.flatMap(key => { const entry = categories.get(key); return entry ? [entry] : [] })
}
