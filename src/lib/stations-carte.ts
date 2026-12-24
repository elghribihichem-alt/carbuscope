/** Station telle que l'utilisent les cartes « une chose et les stations autour » (Trafic routier, Gares de louages). */
import { haversineKm } from './geo'

/** [longitude, latitude] */
export type Point = [number, number]
export type StationCarte = {
  id: string; code: string; name: string; brandSlug: string | null; brandName: string; brandColor: string; own: boolean
  gouvernorat: string
  /** Axes desservis (sur l'axe ou par un accès) ; « à proximité » ne compte pas. */
  axes: string[]
  point: Point | null
  /** Position à relever : dessinée, jamais mesurée. */
  aRelever: boolean
  /** Ni fermée, ni en projet. */
  ouverte: boolean
}
export const kmEntre = (a: Point, b: Point) => haversineKm(a[1], a[0], b[1], b[0])
/** Seules ces stations entrent dans une distance. */
export const mesurables = (stations: StationCarte[]) => stations.filter(s => s.point && !s.aRelever && s.ouverte)
export const nombre = (n: number, decimales = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: decimales }).replace(/\u202f/g, '\u00a0')
export const distance = (km: number) => km < 1 ? `${nombre(Math.round(km * 100) * 10)} m` : `${nombre(km, 1)} km`
