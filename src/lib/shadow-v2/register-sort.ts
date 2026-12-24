import { SHADOW_TYPES, STATUS_LABELS, type ShadowObservation, type ShadowSite } from './contracts'

export const SHADOW_SORT_FIELDS = [
  ['label', 'Nom du point'],
  ['code', 'Référence'],
  ['type', 'Typologie'],
  ['governorate', 'Gouvernorat'],
  ['delegation', 'Délégation'],
  ['observedAt', 'Date du dernier relevé'],
  ['status', 'État du dernier relevé'],
  ['confidence', 'Confiance du dernier relevé'],
  ['observations', 'Nombre de relevés'],
] as const
export type ShadowSortField = typeof SHADOW_SORT_FIELDS[number][0]
export type ShadowSortCriterion = { field: ShadowSortField; direction: 'asc' | 'desc' }
export const DEFAULT_SHADOW_SORT: ShadowSortCriterion[] = [
  { field: 'observedAt', direction: 'desc' }, { field: 'label', direction: 'asc' },
]
const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })
const confidenceRank = { LOW: 1, MEDIUM: 2, HIGH: 3 }

function sortValue(site: ShadowSite, observations: readonly ShadowObservation[], field: ShadowSortField): string | number | null {
  const latest = observations[0]
  switch (field) {
    case 'label': return site.label.trim() || null
    case 'code': return site.code.trim() || null
    case 'type': return SHADOW_TYPES.find(([id]) => id === site.type)?.[1] ?? site.type
    case 'governorate': return site.location.governorates.map(area => area.name).sort(collator.compare).join(' / ') || null
    case 'delegation': return site.location.delegations.map(area => area.name).sort(collator.compare).join(' / ') || null
    case 'observedAt': return latest ? Date.parse(latest.values.observedAt) : null
    case 'status': return latest ? STATUS_LABELS[latest.status] : null
    case 'confidence': return latest ? confidenceRank[latest.values.confidence] : null
    case 'observations': return observations.length
  }
}

/** Observations are ordered by observation date and reception date by the workspace. */
export function sortShadowSites(sites: readonly ShadowSite[], observations: ReadonlyMap<string, ShadowObservation[]>, criteria: readonly ShadowSortCriterion[]): ShadowSite[] {
  const rows = sites.map(site => ({ site, values: criteria.map(criterion => sortValue(site, observations.get(site.id) ?? [], criterion.field)) }))
  rows.sort((left, right) => {
    for (let index = 0; index < criteria.length; index++) {
      const a = left.values[index]
      const b = right.values[index]
      // Unknown values stay last in both directions, including points without a dated observation.
      if (a === null || b === null) {
        if (a !== b) return a === null ? 1 : -1
        continue
      }
      const difference = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b))
      if (difference) return criteria[index].direction === 'asc' ? difference : -difference
    }
    return collator.compare(left.site.code, right.site.code) || collator.compare(left.site.id, right.site.id)
  })
  return rows.map(row => row.site)
}
