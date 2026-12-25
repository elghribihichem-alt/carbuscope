/** Station telle que l'utilisent les cartes « une chose et les stations autour » (Trafic routier, Gares de louages). */
import { haversineKm } from './geo'

/** [longitude, latitude] */
export type Point = [number, number]
export type StationCarte = {
  id: string; code: string; name: string; brandSlug: string | null; brandName: string; brandColor: string; own: boolean
  gouvernorat: string; delegation: string | null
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

const DMS = /^(\d{1,2})\s*[°º]\s*(\d{1,2})\s*['’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|'')\s*N\s*[,;]?\s*(\d{1,2})\s*[°º]\s*(\d{1,2})\s*['’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|'')\s*E$/i
/** « 35°39'48.53"N 10°05'31.13"E », tel que Google l'affiche, devient « 35.663481, 10.091981 ». */
const enDecimal = (t: string) => {
  const m = t.match(DMS); if (!m) return t
  const n = m.slice(1).map(v => Number(v.replace(',', '.')))
  return `${(n[0] + n[1] / 60 + n[2] / 3600).toFixed(6)}, ${(n[3] + n[4] / 60 + n[5] / 3600).toFixed(6)}`
}
/** « 36.71, 10.37 », des degrés, minutes et secondes, ou un lien Google Maps complet. Un lien court ne contient pas la position. */
export function lirePosition(saisie: string): Point | null {
  const t = enDecimal(saisie.trim()), nombre = '(-?\\d{1,2}[.,]\\d+)'
  const m = t.match(new RegExp(`!3d${nombre}!4d${nombre}`)) ?? t.match(new RegExp(`[?&](?:q|query|ll|destination)=${nombre}(?:,|%2C)\\+?${nombre}`, 'i')) ?? t.match(new RegExp(`@${nombre},${nombre}`)) ?? t.match(new RegExp(`^${nombre}\\s*[,;\\s]\\s*${nombre}$`))
  if (!m) return null
  const lat = Number(m[1].replace(',', '.')), lng = Number(m[2].replace(',', '.'))
  return lat >= 30 && lat <= 38 && lng >= 7 && lng <= 12.5 ? [lng, lat] : null
}
