/**
 * Ce que fait le conducteur après avoir vu une face : la route qu'il suit, les stations devant lesquelles il passe, et la première des nôtres.
 * Réseau : OpenStreetMap, routes principales seulement (tooling/preparer-reseau-conduite.cjs), avec leurs sens uniques. Une petite rue, ou un
 * demi-tour fait ailleurs qu'à un carrefour du réseau, n'est pas connu : le résultat aide à choisir, il se confirme sur place.
 * Un conducteur voit la face qui le regarde : une face tournée vers le sud-ouest est vue en roulant vers le nord-est.
 */
import type { Orientation } from './affichage'
import { kmEntre, mesurables, type Point, type StationCarte } from './stations-carte'

export type ReseauLivre = { source: string; noms: string[]; noeuds: number[]; aretes: number[][] }
type Arete = { a: number; b: number; unique: boolean; nom: string; points: Point[]; cumul: number[]; longueur: number }
export type Reseau = { aretes: Arete[]; sorties: number[][]; grille: Map<string, number[]> }
/** Un sens de circulation sur une arête : numéro de l'arête × 2, plus 1 quand on la remonte. */
type Voie = number
type Accroche = { voie: Voie; m: number; ecart: number; droite: boolean; cap: number }

const PAS = 0.005, ROSE: Orientation[] = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
/** Au-delà, ce panneau ne se lit pas depuis cette route. */
const VUE_M = 70
/** Au-delà, la station n'est pas au bord de cette route. */
const BORD_M = 90
export const TRAJET_MAX_KM = 8
const plan = (de: Point, a: Point): Point => [(a[0] - de[0]) * Math.cos(de[1] * Math.PI / 180) * 111_320, (a[1] - de[1]) * 110_540]
const capDe = ([x, y]: Point) => (Math.atan2(x, y) * 180 / Math.PI + 360) % 360
const ecartCap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
const case_ = (p: Point) => [Math.floor(p[0] / PAS), Math.floor(p[1] / PAS)]
export const versRose = (cap: number) => ROSE[Math.round(cap / 45) % 8]
export const opposee = (o: Orientation) => ROSE[(ROSE.indexOf(o) + 4) % 8]

export function ouvrirReseau(livre: ReseauLivre): Reseau {
  const noeuds: Point[] = []
  for (let i = 0, x = 0, y = 0; i < livre.noeuds.length; i += 2) { x += livre.noeuds[i]; y += livre.noeuds[i + 1]; noeuds.push([x / 1e5, y / 1e5]) }
  const sorties: number[][] = noeuds.map(() => []), grille = new Map<string, number[]>()
  const aretes = livre.aretes.map(([a, b, unique, nom, ...ecarts], i): Arete => {
    const points: Point[] = [noeuds[a]]; let x = Math.round(noeuds[a][0] * 1e5), y = Math.round(noeuds[a][1] * 1e5)
    for (let k = 0; k < ecarts.length; k += 2) { x += ecarts[k]; y += ecarts[k + 1]; points.push([x / 1e5, y / 1e5]) }
    points.push(noeuds[b])
    const cumul = [0]; for (let k = 1; k < points.length; k++) cumul.push(cumul[k - 1] + Math.hypot(...plan(points[k - 1], points[k])))
    sorties[a].push(i * 2); if (!unique) sorties[b].push(i * 2 + 1)
    const cases = new Set<string>()
    for (let k = 1; k < points.length; k++) { const [u, v] = case_(points[k - 1]), [s, t] = case_(points[k]); for (let c = Math.min(u, s); c <= Math.max(u, s); c++) for (let d = Math.min(v, t); d <= Math.max(v, t); d++) cases.add(`${c},${d}`) }
    for (const c of cases) grille.set(c, [...grille.get(c) ?? [], i])
    return { a, b, unique: Boolean(unique), nom: livre.noms[nom], points, cumul, longueur: cumul.at(-1)! }
  })
  return { aretes, sorties, grille }
}

/** Les sens de circulation près d'un point, du plus proche au plus éloigné. */
function accrocher(r: Reseau, p: Point, maxM: number): Accroche[] {
  const [u, v] = case_(p), vues = new Set<number>(), liste: Accroche[] = []
  for (let c = u - 1; c <= u + 1; c++) for (let d = v - 1; d <= v + 1; d++) for (const i of r.grille.get(`${c},${d}`) ?? []) vues.add(i)
  for (const i of vues) {
    const { points, cumul, longueur, unique } = r.aretes[i]; let pris: { ecart: number; m: number; cap: number; droite: boolean } | null = null
    for (let k = 1; k < points.length; k++) {
      const a = plan(p, points[k - 1]), b = plan(p, points[k]), s: Point = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...s)
      if (!l) continue
      const t = Math.max(0, Math.min(1, -(a[0] * s[0] + a[1] * s[1]) / l ** 2)), pied: Point = [a[0] + t * s[0], a[1] + t * s[1]], ecart = Math.hypot(...pied)
      if (ecart <= maxM && (!pris || ecart < pris.ecart)) pris = { ecart, m: cumul[k - 1] + t * l, cap: capDe(s), droite: s[0] * -pied[1] - s[1] * -pied[0] < 0 }
    }
    if (!pris) continue
    liste.push({ voie: i * 2, ...pris })
    if (!unique) liste.push({ voie: i * 2 + 1, ecart: pris.ecart, m: longueur - pris.m, cap: (pris.cap + 180) % 360, droite: !pris.droite })
  }
  return liste.sort((a, b) => a.ecart - b.ecart)
}

type Acces = { station: StationCarte; m: number; droite: boolean }
/** Par où l'on entre dans chaque station ouverte et bien placée : la route au bord de laquelle elle se trouve. */
export function accesStations(r: Reseau, stations: StationCarte[]): Map<Voie, Acces[]> {
  const parVoie = new Map<Voie, Acces[]>()
  for (const station of mesurables(stations)) {
    const pres = accrocher(r, station.point!, BORD_M)
    for (const x of pres) if (x.ecart <= pres[0].ecart + 25 && (x.droite || x.voie >> 1 === pres[0].voie >> 1)) parVoie.set(x.voie, [...parVoie.get(x.voie) ?? [], { station, m: x.m, droite: x.droite }])
  }
  for (const l of parVoie.values()) l.sort((a, b) => a.m - b.m)
  return parVoie
}

export type Arrivee = { station: StationCarte; /** Par la route. */ km: number; /** À droite du conducteur ; sinon il doit traverser. */ droite: boolean }
export type Sens = {
  /** Où va le conducteur qui voit la face. */
  vers: Orientation; route: string
  /** Le panneau est à droite de la route, vu du conducteur. */
  panneauADroite: boolean
  /** La première de nos stations sur son chemin, avec la distance directe ; null à plus de TRAJET_MAX_KM. */
  notre: (Arrivee & { direct: number }) | null
  /** Les stations d'autres enseignes où il peut s'arrêter avant la nôtre : à sa droite, ou à gauche si la nôtre y est aussi. Sans station à nous : celles des premiers kilomètres. */
  avant: Arrivee[]
  trace: Point[]; voies: Voie[]
}
const troncon = ({ points, cumul }: Arete, de: number, a: number): Point[] => {
  const en = (m: number): Point => { const k = Math.max(1, cumul.findIndex(c => c >= m - 1e-6)), t = (m - cumul[k - 1]) / (cumul[k] - cumul[k - 1] || 1); return [points[k - 1][0] + t * (points[k][0] - points[k - 1][0]), points[k - 1][1] + t * (points[k][1] - points[k - 1][1])] }
  return [en(de), ...points.filter((_, k) => cumul[k] > de && cumul[k] < a), en(a)]
}

function rouler(r: Reseau, acces: Map<Voie, Acces[]>, face: Point, d: Accroche): Sens {
  type Etat = { voie: Voie; cout: number; avant: Etat | null }
  const vus = new Set<Voie>(), max = TRAJET_MAX_KM * 1000, file: Etat[] = [{ voie: d.voie, cout: -d.m, avant: null }]
  let fin: { etat: Etat; a: Acces; m: number } | null = null, loin: Etat = file[0]
  while (file.length) {
    let k = 0; for (let i = 1; i < file.length; i++) if (file[i].cout < file[k].cout) k = i
    const e = file.splice(k, 1)[0], depart = e.avant === null
    if (e.cout > max || (fin && e.cout >= fin.m)) break
    // La voie de départ peut être reprise en entier, après un tour : seul son premier morceau est déjà fait.
    if (!depart) { if (vus.has(e.voie)) continue; vus.add(e.voie); if (e.cout > loin.cout) loin = e }
    for (const a of acces.get(e.voie) ?? []) if (a.station.own && e.cout + a.m > (depart ? 0 : -1) && e.cout + a.m <= max && (!fin || e.cout + a.m < fin.m)) fin = { etat: e, a, m: e.cout + a.m }
    const arete = r.aretes[e.voie >> 1], bout = e.voie & 1 ? arete.a : arete.b, suite = r.sorties[bout].filter(v => v !== (e.voie ^ 1))
    for (const v of suite) file.push({ voie: v, cout: e.cout + arete.longueur, avant: e })
  }
  const chemin: Etat[] = []; for (let e: Etat | null = fin?.etat ?? loin; e; e = e.avant) chemin.unshift(e)
  const arret = fin?.m ?? Math.min(3000, max), avant: Arrivee[] = [], trace: Point[] = [], dejaVues = new Set<string>()
  for (const e of chemin) {
    const arete = r.aretes[e.voie >> 1], de = Math.max(0, -e.cout), a = Math.min(arete.longueur, arret - e.cout)
    if (a <= de) continue
    for (const x of acces.get(e.voie) ?? []) if (!x.station.own && (x.droite || (fin && !fin.a.droite)) && x.m > de && x.m < a && !dejaVues.has(x.station.id)) { dejaVues.add(x.station.id); avant.push({ station: x.station, km: (e.cout + x.m) / 1000, droite: x.droite }) }
    trace.push(...e.voie & 1 ? troncon(arete, arete.longueur - a, arete.longueur - de).reverse() : troncon(arete, de, a))
  }
  return { vers: versRose(d.cap), route: r.aretes[d.voie >> 1].nom, panneauADroite: d.droite, notre: fin ? { station: fin.a.station, km: fin.m / 1000, droite: fin.a.droite, direct: kmEntre(face, fin.a.station.point!) } : null, avant, trace, voies: chemin.map(e => e.voie) }
}

/**
 * Les sens de circulation qui voient une face. Orientation connue : un seul. Inconnue : les deux sens de la route la plus proche.
 * Vide : aucune route du réseau à moins de VUE_M, ou aucune que cette face regarde.
 */
export function lireFace(r: Reseau, acces: Map<Voie, Acces[]>, point: Point, orientation: Orientation | null): Sens[] {
  const pres = accrocher(r, point, VUE_M)
  if (orientation) { const cap = (ROSE.indexOf(orientation) * 45 + 180) % 360, x = pres.find(a => ecartCap(a.cap, cap) <= 60); return x ? [rouler(r, acces, point, x)] : [] }
  const aller = pres[0], retour = aller && pres.find(a => ecartCap(a.cap, aller.cap) >= 120)
  return [aller, retour].flatMap(x => x ? [rouler(r, acces, point, x)] : [])
}
/** Où se trouve un point le long d'un trajet, en km depuis son départ ; null à plus de VUE_M. */
export function kmLeLong(trace: Point[], p: Point): number | null {
  let fait = 0, pris: { ecart: number; m: number } | null = null
  for (let k = 1; k < trace.length; k++) {
    const a = plan(p, trace[k - 1]), b = plan(p, trace[k]), s: Point = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...s)
    if (!l) continue
    const t = Math.max(0, Math.min(1, -(a[0] * s[0] + a[1] * s[1]) / l ** 2)), ecart = Math.hypot(a[0] + t * s[0], a[1] + t * s[1])
    if (!pris || ecart < pris.ecart) pris = { ecart, m: fait + t * l }
    fait += l
  }
  return pris && pris.ecart <= VUE_M ? pris.m / 1000 : null
}
