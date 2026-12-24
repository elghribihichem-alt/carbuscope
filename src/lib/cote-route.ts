/**
 * De quel côté d'une route se trouve un point ? Et un autre point est-il du même côté ?
 * Le tracé (OpenStreetMap) passe au milieu de la route, ou entre ses deux chaussées. Sur les 516 stations relevées et posées sur un
 * axe (24/12/2026), la distance médiane au tracé est de 24 m : sous COTE_SUR_M, le côté n'est pas assez sûr et n'est pas donné.
 */
import type { Point } from './stations-carte'

export const COTE_SUR_M = 10
export type Cote = 'NORD' | 'SUD' | 'EST' | 'OUEST'
export const COTES: Record<Cote, string> = { NORD: 'côté nord', SUD: 'côté sud', EST: 'côté est', OUEST: 'côté ouest' }
type Vecteur = [number, number]
/** Position par rapport au tracé, en mètres (x vers l'est, y vers le nord). */
export type PlaceRoute = { metres: number; ecart: Vecteur; sens: Vecteur }

const vers = (de: Point, a: Point): Vecteur => [(a[0] - de[0]) * Math.cos(de[1] * Math.PI / 180) * 111_320, (a[1] - de[1]) * 110_540]
const scalaire = (a: Vecteur, b: Vecteur) => a[0] * b[0] + a[1] * b[1]
const croise = (a: Vecteur, b: Vecteur) => a[0] * b[1] - a[1] * b[0]

export function placeSurRoute(p: Point, lignes: Point[][]): PlaceRoute | null {
  let place: PlaceRoute | null = null
  for (const ligne of lignes) for (let i = 1; i < ligne.length; i++) {
    const a = vers(p, ligne[i - 1]), b = vers(p, ligne[i]), d: Vecteur = [b[0] - a[0], b[1] - a[1]], longueur = Math.hypot(...d)
    if (!longueur) continue
    const t = Math.max(0, Math.min(1, -scalaire(a, d) / longueur ** 2)), pied: Vecteur = [a[0] + t * d[0], a[1] + t * d[1]], metres = Math.hypot(...pied)
    if (!place || metres < place.metres) place = { metres, ecart: [-pied[0], -pied[1]], sens: [d[0] / longueur, d[1] / longueur] }
  }
  return place
}

/** Côté dit avec les points cardinaux ; null trop près du tracé. */
export function coteDe({ metres, ecart: [x, y] }: PlaceRoute): Cote | null {
  if (metres < COTE_SUR_M) return null
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'EST' : 'OUEST') : (y > 0 ? 'NORD' : 'SUD')
}

/**
 * Même côté ? null si l'un des deux est trop près du tracé. Les morceaux du tracé ne sont pas tous dessinés dans le même sens :
 * on les remet d'abord dans le sens « de a vers b » ; pour deux points presque face à face, dans le même sens l'un que l'autre.
 */
export function memeCote(a: Point, placeA: PlaceRoute, b: Point, placeB: PlaceRoute): boolean | null {
  if (placeA.metres < COTE_SUR_M || placeB.metres < COTE_SUR_M) return null
  const trajet = vers(a, b), faceAFace = Math.hypot(...trajet) < 300
  const direA = croise(placeA.sens, placeA.ecart) * (faceAFace ? 1 : Math.sign(scalaire(placeA.sens, trajet)) || 1)
  const direB = croise(placeB.sens, placeB.ecart) * (Math.sign(scalaire(placeB.sens, faceAFace ? placeA.sens : trajet)) || 1)
  return Math.sign(direA) === Math.sign(direB)
}
