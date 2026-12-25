/**
 * Ce que fait le conducteur après avoir vu une face : la route qu'il suit, les stations devant lesquelles il passe, et la première des nôtres.
 * Réseau : OpenStreetMap, des autoroutes aux rues tertiaires, bretelles comprises (tooling/preparer-reseau-conduite.cjs), avec leurs sens uniques. Une rue de quartier, ou un
 * demi-tour fait ailleurs qu'à un carrefour du réseau, n'est pas connu : le résultat aide à choisir, il se confirme sur place.
 * Un conducteur voit la face qui le regarde : une face tournée vers le sud-ouest est vue en roulant vers le nord-est.
 */
import type { Orientation } from './affichage'
import { destinationsDe } from './destinations'
import { kmEntre, mesurables, type Point, type StationCarte } from './stations-carte'

export type ReseauLivre = { source: string; noms: string[]; noeuds: number[]; aretes: number[][] }
type Arete = { a: number; b: number; unique: boolean; giratoire: boolean; /** 0 grande route, 1 rue tertiaire, 2 bretelle. */ rang: number; nom: string; points: Point[]; cumul: number[]; longueur: number }
export type Reseau = { aretes: Arete[]; sorties: number[][]; grille: Map<string, number[]> }
/** Un sens de circulation sur une arête : numéro de l'arête × 2, plus 1 quand on la remonte. */
type Voie = number
type Accroche = { voie: Voie; m: number; ecart: number; droite: boolean; cap: number }

const PAS = 0.005, ROSE: Orientation[] = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
/** Au-delà, ce panneau ne se lit pas depuis cette route. */
const VUE_M = 70
/** Un panneau s'adresse d'abord à la grande route : une rue ou une bretelle ne l'emporte que si elle est nettement plus près. */
const RETRAIT_M = [0, 20, 30]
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
  const aretes = livre.aretes.map(([a, b, nature, nom, ...ecarts], i): Arete => {
    const sens = nature % 3, points: Point[] = [noeuds[a]]; let x = Math.round(noeuds[a][0] * 1e5), y = Math.round(noeuds[a][1] * 1e5)
    for (let k = 0; k < ecarts.length; k += 2) { x += ecarts[k]; y += ecarts[k + 1]; points.push([x / 1e5, y / 1e5]) }
    points.push(noeuds[b])
    const cumul = [0]; for (let k = 1; k < points.length; k++) cumul.push(cumul[k - 1] + Math.hypot(...plan(points[k - 1], points[k])))
    sorties[a].push(i * 2); if (!sens) sorties[b].push(i * 2 + 1)
    const cases = new Set<string>()
    for (let k = 1; k < points.length; k++) { const [u, v] = case_(points[k - 1]), [s, t] = case_(points[k]); for (let c = Math.min(u, s); c <= Math.max(u, s); c++) for (let d = Math.min(v, t); d <= Math.max(v, t); d++) cases.add(`${c},${d}`) }
    for (const c of cases) grille.set(c, [...grille.get(c) ?? [], i])
    return { a, b, unique: sens > 0, giratoire: sens === 2, rang: Math.floor(nature / 3), nom: livre.noms[nom], points, cumul, longueur: cumul.at(-1)! }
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

type Entree = { station: StationCarte; m: number; droite: boolean }
export type Acces = Map<Voie, Entree[]>
/** Par où l'on entre dans chaque station ouverte et bien placée : la route au bord de laquelle elle se trouve. */
export function accesStations(r: Reseau, stations: StationCarte[]): Acces {
  const parVoie: Acces = new Map()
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
  /** Toutes les stations atteintes par la route à TRAJET_MAX_KM au plus, de la plus proche à la plus éloignée. */
  stations: Arrivee[]
  trace: Point[]; voies: Voie[]
  /** Où l'on se trouve sur la première voie, en mètres, en voyant la face. */
  depart: number
}
const troncon = ({ points, cumul }: Arete, de: number, a: number): Point[] => {
  const en = (m: number): Point => { const k = Math.max(1, cumul.findIndex(c => c >= m - 1e-6)), t = (m - cumul[k - 1]) / (cumul[k] - cumul[k - 1] || 1); return [points[k - 1][0] + t * (points[k][0] - points[k - 1][0]), points[k - 1][1] + t * (points[k][1] - points[k - 1][1])] }
  return [en(de), ...points.filter((_, k) => cumul[k] > de && cumul[k] < a), en(a)]
}

/** File de priorité : le moins loin d'abord. */
function pousser<T extends { cout: number }>(tas: T[], x: T) { let i = tas.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (tas[p].cout <= x.cout) break; tas[i] = tas[p]; i = p } tas[i] = x }
function tirer<T extends { cout: number }>(tas: T[]): T {
  const premier = tas[0], x = tas.pop()!
  if (tas.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= tas.length) break; if (k + 1 < tas.length && tas[k + 1].cout < tas[k].cout) k++; if (tas[k].cout >= x.cout) break; tas[i] = tas[k]; i = k } tas[i] = x }
  return premier
}
function rouler(r: Reseau, acces: Acces, face: Point, d: Accroche): Sens {
  type Etat = { voie: Voie; cout: number; avant: Etat | null }
  const vus = new Set<Voie>(), max = TRAJET_MAX_KM * 1000, file: Etat[] = [{ voie: d.voie, cout: -d.m, avant: null }], atteintes = new Map<string, { etat: Etat; a: Entree; m: number }>()
  let fin: { etat: Etat; a: Entree; m: number } | null = null, loin: Etat = file[0]
  while (file.length) {
    const e = tirer(file), depart = e.avant === null
    if (e.cout > max) break
    // La voie de départ peut être reprise en entier, après un tour : seul son premier morceau est déjà fait.
    if (!depart) { if (vus.has(e.voie)) continue; vus.add(e.voie); if (e.cout > loin.cout) loin = e }
    for (const a of acces.get(e.voie) ?? []) {
      const m = e.cout + a.m
      if (m <= (depart ? 0 : -1) || m > max || m >= (atteintes.get(a.station.id)?.m ?? Infinity)) continue
      const x = { etat: e, a, m }; atteintes.set(a.station.id, x)
      if (a.station.own && (!fin || m < fin.m)) fin = x
    }
    const arete = r.aretes[e.voie >> 1], bout = e.voie & 1 ? arete.a : arete.b
    for (const v of r.sorties[bout]) if (v !== (e.voie ^ 1) && !vus.has(v)) pousser(file, { voie: v, cout: e.cout + arete.longueur, avant: e })
  }
  const chemin: Etat[] = []; for (let e: Etat | null = fin?.etat ?? loin; e; e = e.avant) chemin.unshift(e)
  const arret = fin?.m ?? Math.min(3000, max), avant: Arrivee[] = [], trace: Point[] = [], dejaVues = new Set<string>()
  for (const e of chemin) {
    const arete = r.aretes[e.voie >> 1], de = Math.max(0, -e.cout), a = Math.min(arete.longueur, arret - e.cout)
    if (a <= de) continue
    for (const x of acces.get(e.voie) ?? []) if (!x.station.own && (x.droite || (fin && !fin.a.droite)) && x.m > de && x.m < a && !dejaVues.has(x.station.id)) { dejaVues.add(x.station.id); avant.push({ station: x.station, km: (e.cout + x.m) / 1000, droite: x.droite }) }
    trace.push(...e.voie & 1 ? troncon(arete, arete.longueur - a, arete.longueur - de).reverse() : troncon(arete, de, a))
  }
  // Une station vue en chemin garde la distance et le côté de ce chemin : l'écran ne dit pas deux choses.
  const enChemin = new Map(avant.map(a => [a.station.id, a])), stations = [...atteintes.values()].map(({ a, m }): Arrivee => enChemin.get(a.station.id) ?? { station: a.station, km: m / 1000, droite: a.droite }).sort((a, b) => a.km - b.km)
  return { vers: versRose(d.cap), route: r.aretes[d.voie >> 1].nom, panneauADroite: d.droite, notre: fin ? { station: fin.a.station, km: fin.m / 1000, droite: fin.a.droite, direct: kmEntre(face, fin.a.station.point!) } : null, avant, stations, trace, voies: chemin.map(e => e.voie), depart: d.m }
}

const DEJA_LUES = new WeakMap<Acces, Map<string, Sens[]>>()
/**
 * Les sens de circulation qui voient une face. Orientation connue : un seul. Inconnue : les deux sens de la route la plus proche.
 * Vide : aucune route du réseau à moins de VUE_M, ou aucune que cette face regarde.
 */
export function lireFace(r: Reseau, acces: Acces, point: Point, orientation: Orientation | null): Sens[] {
  // Le trajet ne dépend que du lieu, de l'orientation et des stations : noter un constat ou une orientation ne refait pas tout le parc.
  const lues = DEJA_LUES.get(acces) ?? new Map<string, Sens[]>(), cle = `${point}|${orientation}`, deja = lues.get(cle)
  if (deja) return deja
  const sens = chercherSens(r, acces, point, orientation)
  DEJA_LUES.set(acces, lues.set(cle, sens))
  return sens
}
function chercherSens(r: Reseau, acces: Acces, point: Point, orientation: Orientation | null): Sens[] {
  // Un panneau posé près d'un rond-point se lit depuis la route qui y arrive ou en part, pas depuis l'anneau.
  const recul = (x: Accroche) => x.ecart + RETRAIT_M[r.aretes[x.voie >> 1].rang], tous = accrocher(r, point, VUE_M).sort((x, y) => recul(x) - recul(y)), routes = tous.filter(a => !r.aretes[a.voie >> 1].giratoire), pres = routes.length ? routes : tous
  if (orientation) { const cap = (ROSE.indexOf(orientation) * 45 + 180) % 360, x = pres.find(a => ecartCap(a.cap, cap) <= 60); return x ? [rouler(r, acces, point, x)] : [] }
  const aller = pres[0], retour = aller && pres.find(a => ecartCap(a.cap, aller.cap) >= 120)
  return [aller, retour].flatMap(x => x ? [rouler(r, acces, point, x)] : [])
}
/** En suivant la route tout droit : à chaque carrefour, la sortie qui tourne le moins. */
function toutDroit(r: Reseau, sens: Sens, metres: number): Point {
  let voie = sens.voies[0], de = sens.depart, reste = metres, cap = 0
  for (let tours = 0; ; tours++) {
    const a = r.aretes[voie >> 1], remonte = Boolean(voie & 1), a_ = Math.min(a.longueur, de + reste), morceau = remonte ? troncon(a, a.longueur - a_, a.longueur - de).reverse() : troncon(a, de, a_)
    reste -= a.longueur - de
    // Le cap se mesure sur les 60 derniers mètres de route, jamais sur un anneau.
    if (!a.giratoire) { const fin = morceau.at(-1)!; cap = capDe(plan(morceau.findLast(q => Math.hypot(...plan(q, fin)) >= 60) ?? morceau[0], fin)) }
    let sorties = r.sorties[remonte ? a.a : a.b].filter(v => v !== (voie ^ 1))
    if (reste <= 0 || !sorties.length || tours > 200) return morceau.at(-1)!
    // Un rond-point se traverse : on compare toutes ses sorties au cap d'arrivée.
    const anneau = new Set<Voie>(); for (let v = sorties.find(x => r.aretes[x >> 1].giratoire); v !== undefined && !anneau.has(v); ) { anneau.add(v); const suite: Voie[] = r.sorties[r.aretes[v >> 1].b]; sorties = [...new Set([...sorties, ...suite])]; v = suite.find(x => r.aretes[x >> 1].giratoire) }
    const dehors = sorties.filter(v => !r.aretes[v >> 1].giratoire && v !== (voie ^ 1)); if (dehors.length) sorties = dehors
    const grandes = sorties.filter(v => r.aretes[v >> 1].rang < 2); if (r.aretes[voie >> 1].rang < 2 && grandes.length) sorties = grandes
    const tourne = (v: Voie) => { const { points: q } = r.aretes[v >> 1], l = v & 1 ? [...q].reverse() : q; return ecartCap(capDe(plan(l[0], l.find(x => Math.hypot(...plan(l[0], x)) >= 60) ?? l.at(-1)!)), cap) }
    voie = sorties.reduce((x, y) => tourne(y) < tourne(x) ? y : x); de = 0
  }
}
const ESSAI_M = 1000, ECART_SENS_KM = 0.6
/**
 * Entre les deux sens d'une route, celui qui rapproche de la destination écrite par la régie, après 1 km tout droit. Le plus court chemin
 * tromperait : il couperait par une petite rue au lieu de suivre la route annoncée. Aucune réponse quand la destination n'est pas reconnue, quand le panneau
 * y est déjà, ou quand les destinations se contredisent : c'est un indice, l'orientation relevée fait seule foi.
 */
export function sensProbable(r: Reseau, point: Point, sens: Sens[], direction: string, gouvernorat: string): Sens | null {
  if (sens.length !== 2) return null
  const devant = sens.map(s => toutDroit(r, s, ESSAI_M)), voix = [0, 0]
  for (const d of destinationsDe(direction, gouvernorat)) {
    if (kmEntre(point, d.point) < 1) continue
    const [a, b] = devant.map(p => kmEntre(p, d.point))
    if (Math.abs(a - b) >= ECART_SENS_KM) voix[a < b ? 0 : 1]++
  }
  return voix[0] === voix[1] ? null : sens[voix[0] > voix[1] ? 0 : 1]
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
