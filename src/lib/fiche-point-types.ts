/** Fiche d'un point — types partagés client / serveur (sans dépendance serveur). */
export type ObjectifPoint = 'hub' | 'station'
export type QualiteDonnee = 'REEL' | 'ESTIME' | 'DEMONSTRATION' | 'INDISPONIBLE'
export const CERCLES_KM = [1, 3, 5] as const

export type CritereFiche = {
  cle: 'population' | 'acces' | 'reseau' | 'concurrence' | 'hubs' | 'parc'
  libelle: string
  /** Note 0-100, ou null quand la donnée n'est pas réelle : le critère est alors exclu du score. */
  note: number | null
  poids: number
  qualite: QualiteDonnee
  explication: string
}

export type FichePoint = {
  objectif: ObjectifPoint
  point: { lat: number; lng: number }
  territoire: { gouvernorat: string | null; delegation: string | null; delegationCode: string | null; densite: number | null; milieu: 'AGGLOMERATION' | 'PERIURBAIN' | 'LIAISON'; milieuSource: string }
  /** Population estimée dans chaque cercle : répartition surfacique de la population 2024 des délégations. */
  population: { km: number; habitants: number }[]
  /** Tracés des axes proches (portions à 6 km du point), pour les voir sur la carte. */
  traces: { code: string; famille: string | null; lignes: [number, number][][] }[]
  axes: { code: string; famille: string | null; distanceM: number; relation: 'SUR_AXE' | 'PROCHE' }[]
  stations: { km: number; enseigne: number; concurrentes: number; parEnseigne: Record<string, number> }[]
  /** Stations à 5 km (positions fiables) pour la carte. */
  voisines: { lat: number; lng: number; nom: string; enseigne: string; couleur: string; propre: boolean; distanceKm: number }[]
  plusProcheEnseigne: { code: string; nom: string; distanceKm: number } | null
  plusProcheConcurrente: { code: string; nom: string; enseigne: string; distanceKm: number } | null
  /** Hors agglomération : stations à 10 km le long de l'axe principal. */
  corridor: { axe: string; enseigne: number; concurrentes: number } | null
  hubs: { total: number; plusProche: { code: string; nom: string; distanceKm: number } | null }
  parc: { vehicules: number | null; qualite: QualiteDonnee }
  criteres: CritereFiche[]
  score: number | null
  /** Poids réellement appliqués (critères non réels exclus, autres rééchelonnés). */
  poidsAppliques: number
  verdict: 'FAVORABLE' | 'A_ETUDIER' | 'DEFAVORABLE' | 'INSUFFISANT'
  avertissements: string[]
  calculeLe: string
}
