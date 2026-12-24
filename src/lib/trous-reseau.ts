/**
 * Trous du réseau — lecture par délégation, côté client.
 *
 * Question posée par une direction commerciale : « où mes concurrents sont-ils
 * présents et moi absent ? » et, à l'inverse, « où suis-je seul ? ».
 *
 * Situation d'une délégation pour l'enseigne de référence :
 *   ABSENTE    au moins une station concurrente, aucune de l'enseigne ;
 *   DOMINEE    l'enseigne est présente, mais les concurrents comptent au moins
 *              SEUIL_DOMINATION fois plus de stations ;
 *   SEULE      l'enseigne est présente, aucun concurrent retenu ;
 *   EQUILIBREE tous les autres cas.
 *
 * Ce que l'écran ne prétend pas : une délégation sans aucune station n'apparaît
 * pas ici (elle n'est connue que du référentiel administratif) ; c'est l'objet
 * de l'onglet Zones sans station d'Opportunity Radar. Les comptes sont des nombres de
 * stations, jamais des volumes de vente.
 *
 * Les stations sont celles déjà filtrées par l'écran Concurrence (territoire,
 * état, enseignes comparées). La distance à la station de l'enseigne la plus
 * proche, elle, est cherchée dans TOUT le réseau de l'enseigne : la plus proche
 * peut se trouver dans la délégation voisine.
 *
 * Une station au lieu non fiable (lieuNonFiable) ne compte dans aucune délégation : l'écran annonce leur nombre. Si c'est une
 * station de l'enseigne de référence, sa délégation n'est pas dite « absente » : elle est mise de côté, à confirmer.
 */
import type { StationDTO } from './types'
import { cleDelegStation, nomDelegStation, nomGouvStation } from './territoire/station'
import { lieuNonFiable, positionExploitable, positionPrecise } from './proximite-stations'
import { compteDansLeReseau, statutNonVerifie } from './statut-station'
import { stationFieldKnown } from './station-source'

export type SituationDelegation = 'ABSENTE' | 'DOMINEE' | 'SEULE' | 'EQUILIBREE'
export const SEUIL_DOMINATION = 3
export const SITUATIONS: Record<SituationDelegation, { libelle: string; aide: string }> = {
  ABSENTE: { libelle: 'Absente', aide: 'Concurrents présents, aucune station de l’enseigne' },
  DOMINEE: { libelle: 'Dominée', aide: `Concurrents au moins ${SEUIL_DOMINATION} fois plus nombreux` },
  SEULE: { libelle: 'Seule', aide: 'Enseigne présente, aucun concurrent retenu' },
  EQUILIBREE: { libelle: 'Équilibrée', aide: 'Présence comparable' },
}

export type LigneDelegation = {
  cle: string
  gouvernorat: string
  delegation: string
  situation: SituationDelegation
  reference: number
  concurrents: number
  parEnseigne: { slug: string; nom: string; nombre: number }[]
  /** Stations dont l'état n'est pas établi, comptées comme présentes. */
  nonVerifiees: number
  /** Pour une délégation ABSENTE ou DOMINEE : station de l'enseigne la plus proche du centre des concurrents. */
  plusProche: { code: string; nom: string; distanceKm: number } | null
  /** Code d'une station à cadrer sur la carte. */
  codeRepere: string | null
  /** Stations de la délégation : enseigne de référence d'abord, puis concurrents par enseigne. */
  stations: { station: StationDTO; ancreKm: number | null }[]
  /** Station de l'enseigne la plus proche, hors délégation incluse (pour la mini-carte). */
  stationAncre: StationDTO | null
}

export type AnalyseTrous = {
  lignes: LigneDelegation[]; totaux: Record<SituationDelegation, number>; sansDelegation: number
  /** Stations filtrées écartées du calcul, position à relever. */
  horsCalcul: number
  /** Délégations où seule une station non fiable de l'enseigne de référence est annoncée. */
  aConfirmer: number
  /** Tout le réseau de référence est à relever : aucune lecture possible. */
  ancreARelever: boolean
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * @param filtrees   stations retenues par l'écran (enseigne de référence + enseignes comparées)
 * @param ancre      code de l'enseigne de référence
 * @param reseauAncre toutes les stations de l'enseigne de référence, sans filtre territorial
 */
export function analyserTrous(filtrees: StationDTO[], ancre: string, reseauAncre: StationDTO[]): AnalyseTrous {
  const groupes = new Map<string, { gouvernorat: string; delegation: string; stations: StationDTO[] }>()
  const ancreARelever = reseauAncre.length > 0 && reseauAncre.every(lieuNonFiable), annoncees = new Set(reseauAncre.filter(lieuNonFiable).map(s => cleDelegStation(s)))
  let sansDelegation = 0, horsCalcul = 0, aConfirmer = 0
  for (const s of filtrees) {
    if (lieuNonFiable(s)) { horsCalcul++; continue }
    // Sans code ni nom utilisable (position par défaut : le nom livré est celui du chef-lieu), on ne la range nulle part.
    if (!s.delegationCode && !nomDelegStation(s).trim()) { sansDelegation++; continue }
    const cle = cleDelegStation(s)
    const g = groupes.get(cle) ?? { gouvernorat: nomGouvStation(s) || 'Non renseigné', delegation: nomDelegStation(s).trim(), stations: [] }
    g.stations.push(s); groupes.set(cle, g)
  }
  const reperes = reseauAncre.filter(s => positionPrecise(s) && compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const totaux: Record<SituationDelegation, number> = { ABSENTE: 0, DOMINEE: 0, SEULE: 0, EQUILIBREE: 0 }
  const lignes: LigneDelegation[] = []
  if (!ancreARelever) for (const [cle, g] of groupes) {
    const propres = g.stations.filter(s => s.brandSlug === ancre), rivales = g.stations.filter(s => s.brandSlug !== ancre)
    const situation: SituationDelegation = !propres.length ? 'ABSENTE' : !rivales.length ? 'SEULE' : rivales.length >= SEUIL_DOMINATION * propres.length ? 'DOMINEE' : 'EQUILIBREE'
    if (situation === 'ABSENTE' && annoncees.has(cle)) { aConfirmer++; continue }
    const comptes = new Map<string, { slug: string; nom: string; nombre: number }>()
    for (const s of rivales) { const k = s.brandSlug ?? '?'; const c = comptes.get(k) ?? { slug: k, nom: s.brandName, nombre: 0 }; c.nombre++; comptes.set(k, c) }
    let plusProche: LigneDelegation['plusProche'] = null, stationAncre: StationDTO | null = null
    const situees = rivales.filter(positionPrecise)
    if ((situation === 'ABSENTE' || situation === 'DOMINEE') && situees.length && reperes.length) {
      const lat = situees.reduce((t, s) => t + s.lat, 0) / situees.length, lng = situees.reduce((t, s) => t + s.lng, 0) / situees.length
      for (const r of reperes) {
        const d = distanceKm(lat, lng, r.lat, r.lng)
        if (!plusProche || d < plusProche.distanceKm) { plusProche = { code: r.code, nom: r.name, distanceKm: d }; stationAncre = r }
      }
    }
    totaux[situation]++
    lignes.push({ cle, gouvernorat: g.gouvernorat, delegation: g.delegation || `Délégation ${cle} (nom à établir)`, situation, reference: propres.length, concurrents: rivales.length,
      parEnseigne: [...comptes.values()].sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom, 'fr')),
      nonVerifiees: g.stations.filter(s => statutNonVerifie(s.status, stationFieldKnown(s, 'status'))).length,
      plusProche, codeRepere: (situees[0] ?? propres.find(positionExploitable) ?? null)?.code ?? null, stationAncre,
      stations: [...propres, ...rivales.sort((a, b) => a.brandName.localeCompare(b.brandName, 'fr') || a.name.localeCompare(b.name, 'fr'))].map(station => {
        if (station.brandSlug === ancre || !positionPrecise(station)) return { station, ancreKm: null }
        let km: number | null = null
        for (const r of reperes) { const d = distanceKm(station.lat, station.lng, r.lat, r.lng); if (km === null || d < km) km = d }
        return { station, ancreKm: km }
      }) })
  }
  const ordre: Record<SituationDelegation, number> = { ABSENTE: 0, DOMINEE: 1, EQUILIBREE: 2, SEULE: 3 }
  lignes.sort((a, b) => ordre[a.situation] - ordre[b.situation] || b.concurrents - a.concurrents || a.gouvernorat.localeCompare(b.gouvernorat, 'fr') || a.delegation.localeCompare(b.delegation, 'fr'))
  return { lignes, totaux, sansDelegation, horsCalcul, aConfirmer, ancreARelever }
}
