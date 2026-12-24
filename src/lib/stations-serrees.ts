/**
 * Stations serrées (24/12/2026) : groupes de stations voisines de proche en proche, toutes enseignes confondues. Demande de
 * l'utilisateur, à partir de Kairouan : quatre enseignes en moins de 350 m.
 * La distance décide, pas la route : une station qui n'est rattachée à aucun axe (OLA à Kairouan) reste dans son groupe.
 * Des faits, jamais une infraction : ni les dates d'ouverture ni le règlement de chaque commune ne sont connus.
 */
import { enCsv } from './csv'
import { haversineKm } from './geo'
import { libelleDistance, positionPrecise } from './proximite-stations'
import { stationFieldKnown } from './station-source'
import { compteDansLeReseau } from './statut-station'
import { nomDelegStation, nomGouvStation } from './territoire/station'
import type { StationDTO } from './types'

/** 200 m : l'écart demandé sur une même route par les règlements d'urbanisme lus (Zéramdine, Sousse, Houmt Souk). */
export const SEUILS_M = [200, 350, 500] as const
export const SEUIL_DEPART_M = 500
export type GroupeSerre = {
  cle: string; stations: { station: StationDTO; voisineKm: number }[]; enseignes: { slug: string; nom: string; nombre: number }[]
  /** Entre les deux stations les plus éloignées du groupe. */
  etendueKm: number; ecartMinKm: number
  /** Route portée par au moins deux stations du groupe. */
  axe: string | null
  gouvernorat: string; delegation: string
}
export type AnalyseSerrees = { seuilM: number; groupes: GroupeSerre[]; serrees: number; mesurees: number; troisEnseignes: number; parEnseigne: { slug: string; nom: string; serrees: number; total: number }[] }

const ecart = (a: StationDTO, b: StationDTO) => haversineKm(a.lat, a.lng, b.lat, b.lng)
const compter = (stations: StationDTO[]) => {
  const m = new Map<string, { slug: string; nom: string; nombre: number }>()
  for (const s of stations) { const slug = s.brandSlug ?? s.brandName, e = m.get(slug) ?? { slug, nom: s.brandName, nombre: 0 }; e.nombre++; m.set(slug, e) }
  return [...m.values()].sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom, 'fr'))
}
function axeCommun(stations: StationDTO[]): string | null {
  const m = new Map<string, number>()
  for (const s of stations) for (const code of new Set((s.roadLinks ?? []).filter(l => l.relation !== 'NEARBY').map(l => l.code))) m.set(code, (m.get(code) ?? 0) + 1)
  const [premier] = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr', { numeric: true }))
  return premier && premier[1] > 1 ? premier[0] : null
}

/**
 * @param stations toutes celles qui peuvent se grouper ; ne pas les limiter à un territoire, un groupe peut passer d'une délégation à l'autre
 * @param retenues territoire étudié : seuls les groupes qui y ont une station sont rendus, seules ses stations sont comptées
 */
export function analyserSerrees(stations: StationDTO[], seuilM: number, retenues?: ReadonlySet<string>): AnalyseSerrees {
  const situees = stations.filter(s => positionPrecise(s) && compteDansLeReseau(s.status, stationFieldKnown(s, 'status'))).sort((a, b) => a.lat - b.lat || a.id.localeCompare(b.id))
  const seuilKm = seuilM / 1000, margeLat = seuilKm / 110, chef = situees.map((_, i) => i), voisine = situees.map(() => Infinity)
  const racine = (i: number): number => { while (chef[i] !== i) i = chef[i] = chef[chef[i]]; return i }
  for (let i = 0; i < situees.length; i++) for (let j = i + 1; j < situees.length && situees[j].lat - situees[i].lat <= margeLat; j++) {
    const d = ecart(situees[i], situees[j])
    if (d > seuilKm) continue
    chef[racine(i)] = racine(j); voisine[i] = Math.min(voisine[i], d); voisine[j] = Math.min(voisine[j], d)
  }
  const paquets = new Map<number, number[]>()
  situees.forEach((_, i) => { const r = racine(i); paquets.set(r, [...(paquets.get(r) ?? []), i]) })
  const dedans = (s: StationDTO) => !retenues || retenues.has(s.id)
  const groupes = [...paquets.values()].filter(p => p.length > 1 && p.some(i => dedans(situees[i]))).map((p): GroupeSerre => {
    const membres = p.map(i => situees[i]), repere = membres.find(dedans)!
    let etendueKm = 0
    for (const a of membres) for (const b of membres) etendueKm = Math.max(etendueKm, ecart(a, b))
    return { cle: membres.map(s => s.id).sort().join('|'), stations: p.map(i => ({ station: situees[i], voisineKm: voisine[i] })).sort((a, b) => a.voisineKm - b.voisineKm), enseignes: compter(membres), etendueKm, ecartMinKm: Math.min(...p.map(i => voisine[i])),
      axe: axeCommun(membres), gouvernorat: nomGouvStation(repere), delegation: nomDelegStation(repere) }
  }).sort((a, b) => b.stations.length - a.stations.length || b.enseignes.length - a.enseignes.length || a.etendueKm - b.etendueKm)
  const territoire = situees.filter(dedans), serrees = compter(groupes.flatMap(g => g.stations.map(x => x.station)).filter(dedans))
  return { seuilM, groupes, serrees: serrees.reduce((t, e) => t + e.nombre, 0), mesurees: territoire.length, troisEnseignes: groupes.filter(g => g.enseignes.length >= 3).length,
    parEnseigne: compter(territoire).map(e => ({ slug: e.slug, nom: e.nom, total: e.nombre, serrees: serrees.find(x => x.slug === e.slug)?.nombre ?? 0 })) }
}

export const direEnseignes = (g: GroupeSerre) => g.enseignes.map(e => e.nombre > 1 ? `${e.nom} ×${e.nombre}` : e.nom).join(', ')
export const direLieu = (g: GroupeSerre) => [g.delegation, g.gouvernorat].filter(Boolean).join(', ')
export const serreesCsv = (a: AnalyseSerrees) => enCsv([
  ['Groupe', 'Gouvernorat', 'Délégation', 'Route commune', 'Stations du groupe', 'Enseignes du groupe', 'D’un bout à l’autre', 'Station', 'Enseigne', 'Code', 'Voisine la plus proche', 'Latitude', 'Longitude'],
  ...a.groupes.flatMap((g, i) => g.stations.map(({ station: s, voisineKm }) => [i + 1, nomGouvStation(s), nomDelegStation(s), g.axe ?? '', g.stations.length, g.enseignes.length, libelleDistance(g.etendueKm), s.name, s.brandName, s.code, libelleDistance(voisineKm), s.lat, s.lng])),
])
