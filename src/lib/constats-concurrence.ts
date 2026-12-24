/**
 * Constats de la Synthèse Concurrence — phrases calculées, jamais rédigées.
 *
 * Chaque constat part d'un chiffre du périmètre filtré et dit ce qu'il
 * signifie pour l'enseigne de référence. Aucun seuil commercial n'est inventé :
 * on compare des nombres de stations, des distances et des taux de services
 * documentés. Quand la donnée ne permet pas de conclure, le constat le dit.
 */
import type { CompetitionResult } from './competition'
import type { AnalyseTrous } from './trous-reseau'
import { SERVICE_LABELS } from './types'

export type TonConstat = 'alerte' | 'atout' | 'info'
export type Constat = { ton: TonConstat; titre: string; texte: string; vue?: 'trous' | 'nearby' | 'services' | 'method' }

const nombre = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
const distance = (km: number) => km < 1 ? `${nombre(Math.round(km * 100) * 10)} m` : `${nombre(km, 1)} km`
const rangFr = (r: number) => r === 1 ? '1re' : `${r}e`

export function mediane(valeurs: number[]): number | null {
  if (!valeurs.length) return null
  const t = [...valeurs].sort((a, b) => a - b), m = Math.floor(t.length / 2)
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2
}

export type LecturePresence = { rang: number; enseignes: number; part: number | null; leader: { nom: string; nombre: number } | null }
export function lecturePresence(a: CompetitionResult, ancre: string, retenues: string[]): LecturePresence {
  const classees = a.brands.filter(b => b.slug === ancre || retenues.includes(b.slug)).filter(b => b.count > 0).sort((x, y) => y.count - x.count)
  const index = classees.findIndex(b => b.slug === ancre)
  const leader = classees[0] && classees[0].slug !== ancre ? { nom: classees[0].name, nombre: classees[0].count } : null
  return { rang: index + 1, enseignes: classees.length, part: index >= 0 ? classees[index].share : null, leader }
}

export function genererConstats(a: CompetitionResult, trous: AnalyseTrous, ancre: string, ancreNom: string, retenues: string[], rayonKm: number): Constat[] {
  const constats: Constat[] = []
  if (!a.mine) return [{ ton: 'info', titre: 'Aucune station de référence', texte: `${ancreNom} n’a aucune station dans ce périmètre. Élargissez les filtres ou consultez les Trous du réseau.`, vue: 'trous' }]

  // 1. Rang
  const p = lecturePresence(a, ancre, retenues)
  if (p.rang > 0) constats.push(p.leader
    ? { ton: p.rang > 2 ? 'alerte' : 'info', titre: `${rangFr(p.rang)} enseigne sur ${p.enseignes}`, texte: `${ancreNom} compte ${nombre(a.mine)} stations (${nombre(p.part ?? 0, 1)} % du périmètre). ${p.leader.nom} mène avec ${nombre(p.leader.nombre)} stations, soit ${nombre(p.leader.nombre - a.mine)} de plus.` }
    : { ton: 'atout', titre: `1re enseigne sur ${p.enseignes}`, texte: `${ancreNom} compte ${nombre(a.mine)} stations, soit ${nombre(p.part ?? 0, 1)} % du périmètre.` })

  // 2. Trous
  const absentes = trous.lignes.filter(l => l.situation === 'ABSENTE')
  if (absentes.length) {
    const rivales = absentes.reduce((t, l) => t + l.concurrents, 0), premiere = absentes[0]
    constats.push({ ton: 'alerte', titre: `Absente de ${nombre(absentes.length)} délégation${absentes.length > 1 ? 's' : ''}`, vue: 'trous',
      texte: `${nombre(rivales)} stations concurrentes y opèrent sans aucune station ${ancreNom}. La plus forte absence : ${premiere.delegation} (${premiere.gouvernorat}), ${nombre(premiere.concurrents)} concurrents${premiere.plusProche ? `, ${ancreNom} la plus proche à ${distance(premiere.plusProche.distanceKm)}` : ''}.` })
  }
  const seules = trous.lignes.filter(l => l.situation === 'SEULE').length
  if (seules) constats.push({ ton: 'atout', titre: `Seule dans ${nombre(seules)} délégation${seules > 1 ? 's' : ''}`, vue: 'trous', texte: `Aucune enseigne comparée n’y est recensée : des positions à défendre en priorité.` })

  // 3. Proximité
  const situees = a.proximity.filter(r => r.distanceKm !== null)
  const med = mediane(situees.map(r => r.distanceKm!))
  if (med !== null) {
    const tresProches = situees.filter(r => r.distanceKm! < 1).length, isolees = situees.filter(r => r.count === 0).length
    constats.push({ ton: tresProches > situees.length / 3 ? 'alerte' : 'info', titre: `Concurrent le plus proche : ${distance(med)} en médiane`, vue: 'nearby',
      texte: `${nombre(tresProches)} station${tresProches > 1 ? 's' : ''} ${ancreNom} sur ${nombre(situees.length)} ont un concurrent à moins de 1 km ; ${nombre(isolees)} n’en ont aucun à ${nombre(rayonKm, 1)} km.` })
  }

  // 4. Gouvernorats
  const terr = a.territories.filter(t => t.name !== 'Non renseigné' && t.mine + t.rivals >= 10)
  if (terr.length >= 2) {
    const part = (t: { mine: number; rivals: number }) => t.mine / (t.mine + t.rivals)
    const faible = [...terr].sort((x, y) => part(x) - part(y))[0], fort = [...terr].sort((x, y) => part(y) - part(x))[0]
    constats.push({ ton: 'info', titre: 'Écarts territoriaux', texte: `Part la plus faible : ${faible.name}, ${nombre(part(faible) * 100)} % (${faible.mine} sur ${faible.mine + faible.rivals}). Part la plus forte : ${fort.name}, ${nombre(part(fort) * 100)} % (${fort.mine} sur ${fort.mine + fort.rivals}). Gouvernorats d’au moins 10 stations.` })
  }

  // 5. Services : le plus grand retard documenté
  const comparables = a.services.filter(s => s.gap !== null && s.mine.known >= 10 && s.rivals.known >= 10)
  const retard = [...comparables].sort((x, y) => x.gap! - y.gap!)[0], avance = [...comparables].sort((x, y) => y.gap! - x.gap!)[0]
  if (retard && retard.gap! <= -10) constats.push({ ton: 'alerte', titre: `Retard de services : ${SERVICE_LABELS[retard.slug] ?? retard.slug}`, vue: 'services',
    texte: `${nombre(retard.mine.pct!)} % des stations ${ancreNom} documentées l’offrent, contre ${nombre(retard.rivals.pct!)} % chez les concurrents (${nombre(-retard.gap!)} points d’écart).` })
  if (avance && avance.gap! >= 10) constats.push({ ton: 'atout', titre: `Avance de services : ${SERVICE_LABELS[avance.slug] ?? avance.slug}`, vue: 'services',
    texte: `${nombre(avance.mine.pct!)} % chez ${ancreNom} contre ${nombre(avance.rivals.pct!)} % chez les concurrents.` })
  if (!comparables.length) constats.push({ ton: 'info', titre: 'Services insuffisamment documentés', vue: 'services', texte: 'Moins de 10 stations documentées par service de part et d’autre : aucun écart n’est affirmé.' })

  // 6. Qualité des données
  const sansEtat = a.brands.filter(b => (b.slug === ancre || retenues.includes(b.slug)) && b.count && b.count - b.statusKnown > b.count / 2)
  if (sansEtat.length) constats.push({ ton: 'info', titre: 'États à établir', vue: 'method',
    texte: `${sansEtat.map(b => `${b.name} (${nombre(b.count - b.statusKnown)} sur ${nombre(b.count)})`).join(', ')} : plus de la moitié des états ne sont pas établis. Toute comparaison de stations « actives » serait biaisée ; les calculs les comptent comme présentes.` })
  return constats
}
