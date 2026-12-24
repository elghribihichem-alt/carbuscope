/**
 * Concurrence par axe routier : combien de stations de chaque enseigne sur chaque axe.
 *
 * Source : les rattachements Station.roadLinks (tooling/rattacher-axes.cjs, axes OSM, contrôle terrain des
 * carrefours). « Sur l'axe » = relations ON_AXIS et ACCESS ; « À proximité » (NEARBY) est compté à part, jamais
 * mélangé : une station à 250 m d'une nationale n'en capte pas le transit comme une station posée dessus.
 * Situation jugée sur le PREMIER CONCURRENT, une enseigne face à une autre, et non sur la somme des concurrents :
 * comparée à la somme de quatre réseaux, une enseigne paraît presque toujours en retard, même quand elle est
 * la première sur l'axe (RN3 : Agil 12, OLA 11, Shell 10, Total 8 → Agil 1re, et non « −18 »).
 *   EN_TETE : devant le premier concurrent · EQUILIBREE : à égalité ou derrière lui de 25 % au plus
 *   DOMINEE : derrière lui de plus de 25 % (RN1 : Agil 19, Total 27 → distancée, et non « coude-à-coude ») · ABSENTE · SEULE.
 * Le total des concurrentes reste affiché pour mesurer la pression globale.
 * Pas de densité au kilomètre ni de plus long tronçon sans station : les tronçons OSM ne sont pas ordonnés bout
 * à bout et une route à deux chaussées compterait double. Ces deux mesures viendront avec le référentiel nettoyé.
 */
import type { StationDTO } from './types'
import { canoniserCodeAxe } from './station-roads'
export type SituationAxe = 'ABSENTE' | 'DOMINEE' | 'EQUILIBREE' | 'EN_TETE' | 'SEULE'
export const SITUATIONS_AXE: Record<SituationAxe, { libelle: string; aide: string }> = {
  ABSENTE: { libelle: 'Absente', aide: 'Aucune station de l’enseigne sur l’axe' },
  DOMINEE: { libelle: 'Distancée', aide: 'Derrière le premier concurrent de plus de 25 %' },
  EQUILIBREE: { libelle: 'Au coude-à-coude', aide: 'À égalité, ou derrière le premier concurrent de 25 % au plus' },
  EN_TETE: { libelle: 'En tête', aide: 'Devant chaque concurrent pris un à un' },
  SEULE: { libelle: 'Seule', aide: 'Aucune enseigne concurrente sur l’axe' },
}
/** Rang, premier concurrent et situation d'une enseigne parmi des effectifs par enseigne. */
export function lireRang(parEnseigne: Record<string, number>, ancre: string) {
  const reference = parEnseigne[ancre] ?? 0
  const rivaux = Object.entries(parEnseigne).filter(([s, v]) => s !== ancre && v > 0).sort((a, b) => b[1] - a[1])
  const premier = rivaux[0] ? { slug: rivaux[0][0], n: rivaux[0][1] } : null
  const rang = reference ? 1 + rivaux.filter(([, v]) => v > reference).length : null
  const enseignes = rivaux.length + (reference ? 1 : 0)
  const situation: SituationAxe = !reference ? 'ABSENTE' : !premier ? 'SEULE' : reference > premier.n ? 'EN_TETE' : reference >= 0.75 * premier.n ? 'EQUILIBREE' : 'DOMINEE'
  return { reference, premier, rang, enseignes, ecartPremier: reference - (premier?.n ?? 0), situation }
}
import { codeGouvStation, nomGouvStation } from './territoire/station'

export type FamilleAxe = 'A' | 'RN' | 'RR' | 'RL' | 'X'
export const FAMILLES_AXE: Record<FamilleAxe, string> = { A: 'Autoroutes', RN: 'Routes nationales', RR: 'Routes régionales', RL: 'Routes locales', X: 'Voies express' }
export function familleAxe(code: string): FamilleAxe {
  const m = code.match(/^(A|RN|RR|RL|X|Z)/)?.[1]
  return m === 'Z' ? 'X' : ((m as FamilleAxe) ?? 'RL')
}

/** Tronçon d'un axe dans un gouvernorat : la même RN1 peut être forte au nord et absente au sud. */
export type TronconGouvernorat = { gouvernorat: string; parEnseigne: Record<string, number>; total: number; reference: number; concurrents: number; rang: number | null; enseignes: number; premier: { slug: string; n: number } | null; ecart: number; situation: SituationAxe; latitudeMoyenne: number | null }
export type StationSurAxe = { station: StationDTO; relation: 'ON_AXIS' | 'ACCESS' | 'NEARBY' }
export type LigneAxe = {
  code: string; famille: FamilleAxe
  /** Stations « sur l'axe » (ON_AXIS + ACCESS), toutes enseignes filtrées. */
  total: number
  parEnseigne: Record<string, number>
  reference: number; concurrents: number
  /** Part de l'enseigne de référence parmi les stations sur l'axe, en %. */
  part: number | null
  situation: SituationAxe
  /** Rang de l'enseigne parmi les enseignes présentes sur l'axe (null si absente). */
  rang: number | null; enseignes: number
  /** Premier concurrent : l'enseigne rivale la plus présente. */
  premier: { slug: string; n: number } | null
  /** Stations de l'enseigne de référence moins celles du PREMIER concurrent (négatif = derrière lui). */
  ecart: number
  /** Lecture par gouvernorat traversé, du nord au sud. */
  troncons: TronconGouvernorat[]
  /** Stations à proximité (≤ 300 m) sans être sur l'axe. */
  proximite: number
  stations: StationSurAxe[]
}

export function analyserAxes(stations: StationDTO[], ancre: string): LigneAxe[] {
  const parAxe = new Map<string, StationSurAxe[]>()
  for (const s of stations) for (const lien of s.roadLinks ?? []) {
    const code = canoniserCodeAxe(lien.code)
    const liste = parAxe.get(code) ?? []
    if (!liste.some(x => x.station.id === s.id)) liste.push({ station: s, relation: lien.relation })
    parAxe.set(code, liste)
  }
  const lignes: LigneAxe[] = []
  for (const [code, liste] of parAxe) {
    const sur = liste.filter(x => x.relation !== 'NEARBY')
    if (!sur.length && !liste.length) continue
    const parEnseigne: Record<string, number> = {}
    for (const { station } of sur) { const k = station.brandSlug ?? '?'; parEnseigne[k] = (parEnseigne[k] ?? 0) + 1 }
    const reference = parEnseigne[ancre] ?? 0, concurrents = sur.length - reference
    const lr = lireRang(parEnseigne, ancre), situation = lr.situation
    const ordre = { ON_AXIS: 0, ACCESS: 1, NEARBY: 2 } as const
    const parGouv = new Map<string, StationDTO[]>()
    for (const { station } of sur) { const g = codeGouvStation(station) ?? 'Non renseigné'; parGouv.set(g, [...(parGouv.get(g) ?? []), station]) }
    const troncons: TronconGouvernorat[] = [...parGouv].map(([, liste]): TronconGouvernorat => {
      const gouvernorat = nomGouvStation(liste[0]) || 'Non renseigné' // regroupé par code, au nom de l'enseigne
      const ref = liste.filter(x => x.brandSlug === ancre).length, conc = liste.length - ref
      const lats = liste.map(x => x.lat).filter(Number.isFinite)
      const pe: Record<string, number> = {}; for (const x of liste) { const k = x.brandSlug ?? '?'; pe[k] = (pe[k] ?? 0) + 1 }
      const rg = lireRang(pe, ancre)
      return { gouvernorat, parEnseigne: pe, total: liste.length, reference: ref, concurrents: conc, rang: rg.rang, enseignes: rg.enseignes, premier: rg.premier, ecart: rg.ecartPremier,
        situation: rg.situation,
        latitudeMoyenne: lats.length ? lats.reduce((a, b) => a + b, 0) / lats.length : null }
    }).sort((a, b) => (b.latitudeMoyenne ?? -90) - (a.latitudeMoyenne ?? -90))
    lignes.push({
      code, famille: familleAxe(code), total: sur.length, parEnseigne, reference, concurrents,
      part: sur.length ? Math.round((reference / sur.length) * 1000) / 10 : null,
      situation, rang: lr.rang, enseignes: lr.enseignes, premier: lr.premier, ecart: lr.ecartPremier, troncons, proximite: liste.length - sur.length,
      stations: [...liste].sort((a, b) => ordre[a.relation] - ordre[b.relation] || (a.station.brandSlug === ancre ? -1 : 0) - (b.station.brandSlug === ancre ? -1 : 0) || a.station.brandName.localeCompare(b.station.brandName, 'fr') || a.station.name.localeCompare(b.station.name, 'fr')),
    })
  }
  const rangFamille: Record<FamilleAxe, number> = { A: 0, RN: 1, X: 2, RR: 3, RL: 4 }
  return lignes.sort((a, b) => b.total - a.total || rangFamille[a.famille] - rangFamille[b.famille] || a.code.localeCompare(b.code, 'fr', { numeric: true }))
}
