/**
 * Proximité concurrentielle d'une station — calcul unique, côté client.
 *
 * Sert la colonne « Concurrence » de Mes stations et la ligne imbriquée.
 * Servira ensuite la vue « Trous du réseau » de Concurrence : même règle,
 * même distance, pour qu'un écran ne contredise jamais l'autre.
 *
 * Règles :
 *   - Distance directe (à vol d'oiseau, formule de haversine). Le temps de
 *     trajet routier reste dans Concurrence › Proximité (accès local).
 *   - Une station compte comme voisine si elle est dans le réseau en service
 *     selon compteDansLeReseau (statut inconnu = présumée présente, déclarée).
 *   - Une position hors de la Tunisie ou marquée inconnue n'est pas utilisée.
 *   - « Concurrent » = enseigne différente de celle de la station regardée,
 *     quel que soit l'espace connecté : la lecture est symétrique.
 */
import type { StationDTO } from './types'
import { stationFieldKnown } from './station-source'
import { compteDansLeReseau, statutNonVerifie } from './statut-station'

export type VoisinProche = { id: string; code: string; name: string; brandSlug: string | null; brandName: string; distanceKm: number; nonVerifie: boolean }
export type ProximiteStation = {
  /** Station d'une autre enseigne la plus proche (sans limite de distance). */
  concurrent: VoisinProche | null
  /** Stations d'autres enseignes à 2 km et à 5 km. */
  concurrents2km: number
  concurrents5km: number
  /** Station de la même enseigne la plus proche, en km. */
  memeEnseigneKm: number | null
}

export const RAYON_PROCHE_KM = 2
export const RAYON_ELARGI_KM = 5

type Situee = Pick<StationDTO, 'lat' | 'lng' | 'source' | 'territoryCheck'>
export function positionExploitable(s: Situee): boolean {
  return stationFieldKnown(s, 'lat') && stationFieldKnown(s, 'lng') && Number.isFinite(s.lat) && Number.isFinite(s.lng)
    && s.lat >= 30 && s.lat <= 38 && s.lng >= 7 && s.lng <= 12
}

/**
 * Position livrée mais non fiable : point partagé par plusieurs stations (géolocalisation par défaut au
 * chef-lieu), à moins de 10 m d'une autre station, ou livrée sous le nom d'une autre (Staroil, décision du 24/12/2026).
 * La station reste visible partout, avec la mention « position à relever ». Les coordonnées livrées sont conservées telles quelles ;
 * elles ne servent simplement à aucun calcul de distance (sinon : faux concurrents « à 0 m »).
 */
export function positionApprochee(s: Pick<StationDTO, 'territoryCheck'>): boolean {
  return (s.territoryCheck ?? '').startsWith('POSITION_')
}
/**
 * Enseignes dont le fichier livré associe les noms à d'autres positions (Staroil, décision du 24/12/2026). Avant le relevé, leur
 * délégation et leur axe ne sont pas plus sûrs que leur point : elles sortent aussi des trous du réseau et de la lecture par axe.
 * Elles restent dans les effectifs et sur les cartes ; le relevé (CONFIRMEE_TERRAIN) les réintègre sans rien changer ici.
 */
const ENSEIGNES_A_RELEVER = ['staroil']
export const lieuNonFiable = (s: Pick<StationDTO, 'territoryCheck' | 'brandSlug'>): boolean => positionApprochee(s) && ENSEIGNES_A_RELEVER.includes(s.brandSlug ?? '')
/** Mention à ajouter au nom d'une station sur une carte ou dans une liste. */
export const mentionPosition = (s: Pick<StationDTO, 'territoryCheck'>) => positionApprochee(s) ? ' · position à relever' : ''
/** Position utilisable pour mesurer une distance : exploitable ET relevée (pas approchée). */
export function positionPrecise(s: Situee): boolean {
  return positionExploitable(s) && !positionApprochee(s)
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Calcule la proximité de chaque station localisée. ~800 stations : quelques millisecondes. */
export function calculerProximites(stations: StationDTO[]): Map<string, ProximiteStation> {
  const situees = stations.filter(positionPrecise)
  const voisines = situees.filter(s => compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const resultat = new Map<string, ProximiteStation>()
  for (const s of situees) {
    let concurrent: VoisinProche | null = null, c2 = 0, c5 = 0, meme: number | null = null
    for (const v of voisines) {
      if (v.id === s.id) continue
      const d = distanceKm(s.lat, s.lng, v.lat, v.lng)
      if (v.brandSlug && v.brandSlug === s.brandSlug) { if (meme === null || d < meme) meme = d; continue }
      if (d <= RAYON_PROCHE_KM) c2++
      if (d <= RAYON_ELARGI_KM) c5++
      if (!concurrent || d < concurrent.distanceKm) concurrent = { id: v.id, code: v.code, name: v.name, brandSlug: v.brandSlug, brandName: v.brandName, distanceKm: d, nonVerifie: statutNonVerifie(v.status, stationFieldKnown(v, 'status')) }
    }
    resultat.set(s.id, { concurrent, concurrents2km: c2, concurrents5km: c5, memeEnseigneKm: meme })
  }
  return resultat
}

/**
 * Concurrents à moins de 2 km, seuls : même règle et mêmes résultats que calculerProximites, assez léger pour le serveur.
 * Une station sans position fiable n'a pas d'entrée.
 */
export function compterConcurrents(stations: readonly (Situee & { id: string; brandSlug: string | null; status: string })[]): Map<string, number> {
  const situees = stations.filter(positionPrecise).sort((a, b) => a.lat - b.lat), MARGE_LAT = 0.02 // un peu plus de 2 km
  const voisines = situees.filter(s => compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const resultat = new Map<string, number>()
  let debut = 0
  for (const s of situees) {
    while (debut < voisines.length && voisines[debut].lat < s.lat - MARGE_LAT) debut++
    let n = 0
    for (let i = debut; i < voisines.length && voisines[i].lat <= s.lat + MARGE_LAT; i++) {
      const v = voisines[i]
      if (v.id === s.id || (v.brandSlug && v.brandSlug === s.brandSlug)) continue
      if (distanceKm(s.lat, s.lng, v.lat, v.lng) <= RAYON_PROCHE_KM) n++
    }
    resultat.set(s.id, n)
  }
  return resultat
}

export function libelleDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`
}
