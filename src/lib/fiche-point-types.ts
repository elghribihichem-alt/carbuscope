/** Fiche d'un point — types partagés client / serveur (sans dépendance serveur). */
import type { Cote } from './cote-route'
import type { Service, TypePoint } from './registre-terrain'

export type ObjectifPoint = 'hub' | 'station'
export const CERCLES_KM = [1, 3, 5] as const

/**
 * Aucune note ni verdict. Station : décision du 24/12/2026 (Kélibia ressortait « défavorable »). Hub : décision du 25/12/2026, la note
 * reviendra quand les garages et la population par cité seront relevés ; ses anciens poids sont gardés dans l'étude du projet.
 */
/** Garages et ateliers à 5 km : le socle commun et ceux de l'enseigne. Seuls ceux vus sur place sont comptés. */
export type GaragesDuPoint = {
  cercles: { km: number; vus: number; aVerifier: number }[]
  /** Combien de garages vus à 3 km proposent chaque service. */
  services: { service: Service; nombre: number }[]
  proches: { lat: number; lng: number; repere: string; type: TypePoint; vu: boolean; distanceKm: number }[]
}
/** Stations sur la même route, à 10 km au plus à vol d'oiseau. */
export type RouteDuPoint = {
  axe: string; distanceM: number; cote: Cote | null
  stations: { nom: string; enseigne: string; couleur: string; propre: boolean; distanceKm: number; memeCote: boolean | null }[]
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
  /** Hub, hors agglomération : stations à 10 km le long de l'axe principal. */
  corridor: { axe: string; enseigne: number; concurrentes: number } | null
  /** Hub seulement ; null aussi quand l'enseigne n'a pas accès à Mobility Hubs. */
  garages: GaragesDuPoint | null
  hubs: { total: number; plusProche: { code: string; nom: string; distanceKm: number; lat: number; lng: number } | null } | null
  /** Lecture « station », quand un axe numéroté passe à 300 m ou moins. */
  route: RouteDuPoint | null
  avertissements: string[]
  calculeLe: string
}
