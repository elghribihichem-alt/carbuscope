import { cleGov, computeCriteria, traficPondereParGouvernorat, type ScoringInputs, type ScoringWeights } from './scoring'

// Automatic signals wait for explicit validation of the business method.
export const SCORING_METHOD_REVIEWED = false

export type Evidence = { origin: string; updatedAt: string | null; estimated: boolean; source: string | null }
export type ScoringProvenance = {
  governorats: Record<string, Evidence>; purchasing: Record<string, Evidence>; land: Record<string, Evidence>
  stations: Record<string, { total: number; unknownStatus: number; sources: string[]; deliveries: string[] }>
  roads: { count: number; source: string | null; observedOn: string | null }
  restricted: boolean
  districts?: { name: string; governorates: string[] }[]
}
export const SCORING_CRITERIA = [
  { key: 'parc', field: 'parc', label: 'Parc automobile', method: 'Stock de véhicules enregistré, normalisé entre les territoires du référentiel. Ce stock ne mesure pas les achats de carburant.', required: 'Parc automobile territorial avec source et millésime.' },
  { key: 'purchasing', field: 'pouvoir', label: 'Pouvoir d’achat', method: 'Indice synthétique sur 100. Sa pertinence pour une implantation carburant et sa pondération restent à valider.', required: 'Indice documenté, méthode, source et date d’observation.' },
  { key: 'trafic', field: 'trafic', label: 'Trafic indicatif', method: 'TMJ × (1 + part des poids lourds / 100), réparti par points du tracé vers le chef-lieu le plus proche, puis normalisé. Ce proxy ne constitue pas un comptage territorial ni une intersection administrative.', required: 'Comptages datés, axes géoréférencés et méthode d’affectation territoriale à revoir.' },
  { key: 'concurrence', field: 'concurrence', label: 'Couverture du réseau', method: 'Ratio parc / stations recensées, hors stations fermées et projets, normalisé. Aucun transfert de clientèle ni volume de vente n’est déduit. Zéro station recensée ne prouve pas une zone blanche.', required: 'Référentiel de stations suffisamment complet, états renseignés et périmètre comparable.' },
  { key: 'foncier', field: 'foncier', label: 'Foncier indicatif', method: 'Moyenne de la disponibilité normalisée et de l’inverse du prix normalisé. Un prix manquant rend ce critère incomplet dans cette lecture.', required: 'Disponibilité et prix du foncier, source et date, puis vérification du site.' },
] as const
export type CriterionKey = typeof SCORING_CRITERIA[number]['key']
export type CriterionAudit = {
  key: CriterionKey; label: string; raw: string; value: number | null; weight: number; effectiveWeight: number
  contribution: number | null; status: 'MISSING' | 'ESTIMATED' | 'UNDOCUMENTED' | 'REFERENCE'
  origin: string; source: string | null; updatedAt: string | null; reason: string
}
export type ScoringAudit = {
  /** Clé : code officiel. `nom` : nom choisi par l'enseigne. */
  key: string; nom: string; name: string; score: number | null; criteria: CriterionAudit[]; missing: number; coverage: number
  weightsValid: boolean; hasAssumptions: boolean; restricted: boolean; stations: number; vehicles: number
}
const finite = (value: unknown, max = Infinity): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
const format = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

/** Qualifies the existing formula without changing its weights or inventing missing observations.
 * Coverage measures input availability only; it is never a confidence or accuracy score. */
export function auditScoring(inputs: ScoringInputs, weights: ScoringWeights): ScoringAudit[] {
  const criteria = computeCriteria(inputs), traffic = traficPondereParGouvernorat(inputs.roads)
  const weightValues = SCORING_CRITERIA.map(item => weights[item.key])
  const sum = weightValues.reduce((total, value) => total + value, 0)
  const weightsValid = weightValues.every(value => finite(value, 100)) && Number.isFinite(sum) && sum > 0
  return inputs.governorats.map(gov => {
    const c = criteria.get(gov.name)!, key = cleGov(gov), provenance = inputs.provenance
    const stationEvidence = provenance?.stations[key]
    const rows: CriterionAudit[] = SCORING_CRITERIA.map(item => {
      const normalized = c[item.field], weight = weights[item.key], effectiveWeight = weightsValid ? 100 * weight / sum : 0
      let available = true, estimated = false, evidence: Evidence | undefined
      let raw = '', reason = '', source: string | null = null
      if (item.key === 'parc') {
        available = finite(gov.vehicles); raw = available ? `${format(gov.vehicles)} véhicules` : 'Non renseigné'
        evidence = provenance?.governorats[key]; estimated = evidence?.estimated ?? false
        reason = 'Valeur du référentiel démographique ; origine documentaire et millésime à vérifier.'
      } else if (item.key === 'purchasing') {
        available = finite(gov.purchasing?.index, 100); raw = available ? `${format(gov.purchasing!.index)} / 100` : 'Indice manquant'
        evidence = provenance?.purchasing[key]; estimated = evidence?.estimated ?? true
        reason = available ? 'Indice enregistré ; une estimation reste une hypothèse.' : 'Aucune valeur neutre n’est substituée dans cette lecture.'
      } else if (item.key === 'trafic') {
        available = traffic.has(key) && finite(traffic.get(key))
        raw = available ? `${format(traffic.get(key)!)} · proxy pondéré` : 'Aucun axe attribué'
        estimated = true; source = provenance?.roads.source ?? null
        reason = available ? 'Affectation approximative vers les chefs-lieux, dépendante du tracé échantillonné ; aucun TMJ territorial mesuré.' : 'Absence de couverture dans le modèle, pas un trafic nul observé.'
      } else if (item.key === 'concurrence') {
        available = finite(gov.vehicles) && Number.isInteger(gov.stationsInService) && gov.stationsInService > 0 && !provenance?.restricted
        raw = gov.stationsInService > 0 ? `${format(gov.vehicles / gov.stationsInService)} véh./station · ${gov.stationsInService} stations` : 'Aucune station en service recensée'
        source = stationEvidence?.sources.length ? stationEvidence.sources.join(' · ') : null
        reason = provenance?.restricted ? 'Périmètre limité par la Matrice : la concurrence du marché ne peut pas être qualifiée.' : !gov.stationsInService ? 'Ratio non calculable ; aucune demande commerciale déduite de cette absence.' : `Stations fermées et projets exclus. ${stationEvidence?.unknownStatus ?? 0} stations à l’état non vérifié sont comptées, par présomption d’existence. Complétude du recensement à vérifier.`
      } else {
        available = finite(gov.land?.availability, 100) && finite(gov.land?.pricePerM2) && gov.land!.pricePerM2! > 0
        raw = gov.land ? `${finite(gov.land.pricePerM2) ? format(gov.land.pricePerM2) : '—'} DT/m² · disponibilité ${finite(gov.land.availability, 100) ? format(gov.land.availability) : '—'}/100` : 'Indicateurs manquants'
        evidence = provenance?.land[key]; estimated = evidence?.estimated ?? true
        reason = available ? 'Indicateur territorial ; aucune parcelle ni faisabilité locale validée.' : 'Prix et disponibilité sont nécessaires ; aucun prix de remplacement n’est utilisé.'
      }
      available = available && finite(normalized, 100)
      source ??= evidence?.source ?? null
      const value = available ? normalized : null
      const status: CriterionAudit['status'] = !available ? 'MISSING' : estimated ? 'ESTIMATED' : source && item.key === 'concurrence' ? 'REFERENCE' : 'UNDOCUMENTED'
      return { key: item.key, label: item.label, raw, value, weight, effectiveWeight, contribution: weightsValid ? weight === 0 ? 0 : value === null ? null : value * weight / sum : null, status, origin: evidence?.origin ?? (item.key === 'concurrence' ? 'Référentiel privé de votre espace' : item.key === 'trafic' ? 'RoadAxis · modèle de répartition' : 'Référentiel de la plateforme'), source, updatedAt: evidence?.updatedAt ?? null, reason }
    })
    const active = rows.filter(row => row.weight > 0), missing = active.filter(row => row.value === null).length
    const score = weightsValid && !missing ? Math.round(10 * rows.reduce((total, row) => total + (row.contribution ?? 0), 0)) / 10 : null
    return { key, nom: gov.nom || gov.name, name: gov.name, score, criteria: rows, missing, coverage: weightsValid ? active.reduce((total, row) => total + (row.value === null ? 0 : row.effectiveWeight), 0) : 0, weightsValid, hasAssumptions: active.some(row => row.status !== 'REFERENCE'), restricted: provenance?.restricted ?? false, stations: gov.stationsInService, vehicles: gov.vehicles }
  })
}
