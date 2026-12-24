/**
 * Gares de louages (24/12/2026) : quelles stations servent les louages, et où l'enseigne est absente.
 * Seules des distances réelles entre gares et stations relevées. Aucun flux, aucun litre, aucune ligne supposée : ils reviendront
 * avec les données des entreprises qui vendent les billets.
 */
import { distance, kmEntre, mesurables, type Point, type StationCarte } from './stations-carte'

/** A_CONFIRMER : le point est dans la bonne ville, à vérifier. DOUTEUSE : dessinée, jamais mesurée. */
export type PositionGare = 'RECUE' | 'A_CONFIRMER' | 'DOUTEUSE'
export const POSITIONS: Record<PositionGare, string> = { RECUE: 'Position reçue', A_CONFIRMER: 'Position à confirmer', DOUTEUSE: 'Position à corriger' }
export type Gare = { id: string; nom: string; point: Point; gouvernorat: string; delegation: string; milieu: 'URBAIN' | 'RURAL'; position: PositionGare; recueLe: string; note: string }
export type EspaceGares = { enseigne: string; gouvernorats: string[]; gares: Gare[]; stations: StationCarte[]; stationsDisponibles: boolean; exporter: boolean }

export const RAYONS_KM = [0.5, 1, 2] as const
export const RAYON_DEPART_KM = 1
/** Au-delà, une station n'est plus « autour » de la gare : la fiche s'arrête là. */
export const RAYON_FICHE_KM = 5
export type Lecture = 'EN_TETE' | 'DISPUTEE' | 'ABSENTE' | 'VIDE' | 'NON_MESUREE'
export const LECTURES = (enseigne: string): Record<Lecture, { libelle: string; aide: string }> => ({
  ABSENTE: { libelle: `Sans ${enseigne}`, aide: `Un concurrent dans le rayon, aucune station ${enseigne}.` },
  DISPUTEE: { libelle: 'Disputée', aide: `${enseigne} est dans le rayon, mais un concurrent est plus près.` },
  EN_TETE: { libelle: `${enseigne} en tête`, aide: `La station la plus proche est ${enseigne}.` },
  VIDE: { libelle: 'Aucune station proche', aide: 'Aucune station dans le rayon.' },
  NON_MESUREE: { libelle: 'Non mesurée', aide: 'La position de la gare est à corriger.' },
})
export type Voisine = { station: StationCarte; km: number }
export type LigneGare = { gare: Gare; voisines: Voisine[]; proche: Voisine | null; mienne: Voisine | null; miennes: number; autres: number; lecture: Lecture }

export function analyserGares(gares: Gare[], stations: StationCarte[], rayonKm: number): LigneGare[] {
  const situees = mesurables(stations)
  return gares.map((gare): LigneGare => {
    if (gare.position === 'DOUTEUSE') return { gare, voisines: [], proche: null, mienne: null, miennes: 0, autres: 0, lecture: 'NON_MESUREE' }
    const voisines = situees.map(station => ({ station, km: kmEntre(gare.point, station.point!) })).sort((a, b) => a.km - b.km)
    const proche = voisines[0] ?? null, mienne = voisines.find(v => v.station.own) ?? null
    const dedans = voisines.filter(v => v.km <= rayonKm), miennes = dedans.filter(v => v.station.own).length
    return { gare, voisines: voisines.filter(v => v.km <= RAYON_FICHE_KM), proche, mienne, miennes, autres: dedans.length - miennes,
      lecture: !dedans.length ? 'VIDE' : !miennes ? 'ABSENTE' : proche!.station.own ? 'EN_TETE' : 'DISPUTEE' }
  })
}
export const compterLectures = (lignes: LigneGare[]) => lignes.reduce((t, l) => ({ ...t, [l.lecture]: t[l.lecture] + 1 }), { ABSENTE: 0, DISPUTEE: 0, EN_TETE: 0, VIDE: 0, NON_MESUREE: 0 } as Record<Lecture, number>)

/** Stations proposées pour une enquête : celles du rayon ; à défaut, la plus proche de l'enseigne ou d'un concurrent. */
export function stationsEnquete(ligne: LigneGare, rayonKm: number): StationCarte[] {
  const dedans = ligne.voisines.filter(v => v.km <= rayonKm).map(v => v.station)
  return dedans.length ? dedans : ligne.proche ? [ligne.proche.station] : []
}

const cellule = (v: string | number) => { const t = String(v), sur = /^[=+\-@\t\r]/.test(t) && typeof v === 'string' ? `'${t}` : t; return /[";\r\n]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur }
export function garesCsv(lignes: LigneGare[], enseigne: string, rayonKm: number, nomLieu: (code: string) => string): string {
  const dire = (v: Voisine | null) => v ? [v.station.name, v.station.brandName, distance(v.km)] : ['', '', ''], lectures = LECTURES(enseigne)
  return '\ufeff' + [
    ['Gare', 'Gouvernorat', 'Délégation', 'Latitude', 'Longitude', 'Position', 'Station la plus proche', 'Enseigne', 'Distance', `Station ${enseigne} la plus proche`, 'Enseigne', 'Distance', `${enseigne} à moins de ${distance(rayonKm)}`, `Autres à moins de ${distance(rayonKm)}`, 'Lecture'],
    ...lignes.map(l => [l.gare.nom, nomLieu(l.gare.gouvernorat), nomLieu(l.gare.delegation), l.gare.point[1], l.gare.point[0], POSITIONS[l.gare.position], ...dire(l.proche), ...dire(l.mienne), l.miennes, l.autres, lectures[l.lecture].libelle]),
  ].map(r => r.map(cellule).join(';')).join('\r\n')
}
