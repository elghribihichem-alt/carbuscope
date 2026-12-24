/**
 * Lecture du comparateur de stations (13 déc. 2026).
 *
 * Ajoute au comparateur descriptif ce qui aide à décider : concurrence,
 * territoire, état et vérification, une colonne « moyenne du réseau » et des
 * constats calculés. Aucun score inventé : chaque ligne vient d'un calcul déjà
 * présent à l'écran (proximité, trous du réseau, population 2024).
 */
import type { StationDTO } from './types'
import { STATUS_LABELS, SERVICE_LABELS } from './types'
import { calculerProximites, libelleDistance, positionPrecise, type ProximiteStation } from './proximite-stations'
import { analyserTrous, SITUATIONS, type AnalyseTrous } from './trous-reseau'
import { compteDansLeReseau } from './statut-station'
import { stationFieldKnown } from './station-source'
import { cleDelegStation } from './territoire/station'
import { casseNomStation } from './libelles-station'

export type LigneLecture = { groupe: 'Concurrence' | 'Territoire' | 'État et vérification'; libelle: string; valeurs: string[]; moyenne: string | null; aide?: string }
export type ConstatComparaison = { ton: 'alerte' | 'atout' | 'info'; texte: string }
export type LectureComparaison = { lignes: LigneLecture[]; constats: ConstatComparaison[]; reference: string; proximites: Map<string, ProximiteStation> }

const nombre = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
const cleDel = (s: StationDTO) => cleDelegStation(s)
const etat = (s: StationDTO) => s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status') ? 'À établir' : STATUS_LABELS[s.status] ?? s.status
const moyenne = (v: number[]) => v.length ? v.reduce((t, x) => t + x, 0) / v.length : null
const ageMois = (iso?: string | null) => { if (!iso) return null; const t = new Date(iso).getTime(); return Number.isNaN(t) ? null : (Date.now() - t) / (30.44 * 864e5) }

/**
 * @param stations    stations comparées (2 à 6)
 * @param reseau      tout le référentiel chargé (toutes enseignes)
 * @param reference   enseigne de l'espace : sa moyenne de réseau sert de repère
 * @param populations population 2024 par clé territoriale (peut être null tant qu'elle charge)
 */
export function lireComparaison(stations: StationDTO[], reseau: StationDTO[], reference: { slug: string; nom: string }, populations: Record<string, number> | null, proximitesCalculees?: Map<string, ProximiteStation>): LectureComparaison {
  const proximites = proximitesCalculees ?? calculerProximites(reseau)
  const enService = reseau.filter(s => compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const trous = new Map<string, AnalyseTrous>()
  for (const slug of new Set(stations.map(s => s.brandSlug ?? ''))) trous.set(slug, analyserTrous(enService, slug, reseau.filter(s => s.brandSlug === slug)))
  const parDelegation = new Map<string, number>()
  for (const s of enService) parDelegation.set(cleDel(s), (parDelegation.get(cleDel(s)) ?? 0) + 1)
  const p = (s: StationDTO) => proximites.get(s.id)

  // Repère : moyenne du réseau de l'espace connecté
  const propres = reseau.filter(s => s.brandSlug === reference.slug && positionPrecise(s))
  const m2 = moyenne(propres.flatMap(s => p(s) ? [p(s)!.concurrents2km] : []))
  const m5 = moyenne(propres.flatMap(s => p(s) ? [p(s)!.concurrents5km] : []))
  const mProche = moyenne(propres.flatMap(s => p(s)?.concurrent ? [p(s)!.concurrent!.distanceKm] : []))
  const mMeme = moyenne(propres.flatMap(s => p(s)?.memeEnseigneKm != null ? [p(s)!.memeEnseigneKm!] : []))
  const mServices = moyenne(propres.map(s => s.services.length))

  const densite = (s: StationDTO) => { const pop = populations?.[cleDel(s)]; return pop ? (parDelegation.get(cleDel(s)) ?? 0) * 1e5 / pop : null }
  const lignes: LigneLecture[] = [
    { groupe: 'Concurrence', libelle: 'Concurrent le plus proche', valeurs: stations.map(s => p(s)?.concurrent ? `${p(s)!.concurrent!.brandName} · ${libelleDistance(p(s)!.concurrent!.distanceKm)}` : p(s) ? 'Aucun localisé' : 'Position à compléter'), moyenne: mProche === null ? null : libelleDistance(mProche) },
    { groupe: 'Concurrence', libelle: 'Concurrents à 2 km', valeurs: stations.map(s => p(s) ? nombre(p(s)!.concurrents2km) : '-'), moyenne: m2 === null ? null : nombre(m2, 1) },
    { groupe: 'Concurrence', libelle: 'Concurrents à 5 km', valeurs: stations.map(s => p(s) ? nombre(p(s)!.concurrents5km) : '-'), moyenne: m5 === null ? null : nombre(m5, 1) },
    { groupe: 'Concurrence', libelle: 'Même enseigne la plus proche', valeurs: stations.map(s => p(s)?.memeEnseigneKm != null ? libelleDistance(p(s)!.memeEnseigneKm!) : '-'), moyenne: mMeme === null ? null : libelleDistance(mMeme), aide: 'Distance à la station de la même enseigne la plus proche (maillage).' },
    { groupe: 'Territoire', libelle: 'Population de la délégation', valeurs: stations.map(s => populations?.[cleDel(s)] ? `${nombre(populations[cleDel(s)])} hab. (2024)` : populations ? 'Non disponible' : 'Chargement…'), moyenne: null },
    { groupe: 'Territoire', libelle: 'Stations pour 100 000 hab.', valeurs: stations.map(s => { const d = densite(s); return d === null ? '-' : nombre(d, 1) }), moyenne: null, aide: 'Toutes enseignes, dans la délégation de la station.' },
    { groupe: 'Territoire', libelle: 'Situation de l’enseigne', valeurs: stations.map(s => { const l = trous.get(s.brandSlug ?? '')?.lignes.find(x => x.cle === cleDel(s)); return l ? `${SITUATIONS[l.situation].libelle} · ${l.reference} face à ${l.concurrents}` : '-' }), moyenne: null, aide: 'Dans la délégation : stations de l’enseigne face aux concurrentes.' },
    { groupe: 'État et vérification', libelle: 'État', valeurs: stations.map(etat), moyenne: null },
    { groupe: 'État et vérification', libelle: 'Dernière vérification', valeurs: stations.map(s => { const a = ageMois(s.lastVerified); return a === null ? 'Jamais vérifiée' : a < 1 ? 'Ce mois-ci' : `Il y a ${nombre(a)} mois` }), moyenne: null },
    { groupe: 'État et vérification', libelle: 'Services documentés', valeurs: stations.map(s => stationFieldKnown(s, 'services') || s.services.length ? nombre(s.services.length) : 'Non documentés'), moyenne: mServices === null ? null : nombre(mServices, 1) },
  ]

  // Constats : seulement ce que les chiffres permettent d'affirmer.
  const constats: ConstatComparaison[] = []
  const nom = (s: StationDTO) => casseNomStation(s.name)
  const avecP = stations.filter(s => p(s))
  if (avecP.length >= 2) {
    const tri = [...avecP].sort((a, b) => p(b)!.concurrents2km - p(a)!.concurrents2km)
    const fort = tri[0], faible = tri[tri.length - 1]
    if (p(fort)!.concurrents2km > p(faible)!.concurrents2km)
      constats.push({ ton: 'alerte', texte: `${nom(fort)} subit la plus forte pression : ${p(fort)!.concurrents2km} concurrent(s) à 2 km, contre ${p(faible)!.concurrents2km} pour ${nom(faible)}.` })
    const isolees = avecP.filter(s => p(s)!.concurrents5km === 0)
    if (isolees.length) constats.push({ ton: 'atout', texte: `${isolees.map(nom).join(', ')} : aucun concurrent à 5 km.` })
    const proches = avecP.filter(s => p(s)!.concurrent && p(s)!.concurrent!.distanceKm < 0.5)
    if (proches.length) constats.push({ ton: 'alerte', texte: `Concurrent à moins de 500 m : ${proches.map(s => `${nom(s)} (${p(s)!.concurrent!.brandName}, ${libelleDistance(p(s)!.concurrent!.distanceKm)})`).join(' ; ')}.` })
    const doublons = avecP.filter(s => p(s)!.memeEnseigneKm !== null && p(s)!.memeEnseigneKm! < 1)
    if (doublons.length) constats.push({ ton: 'info', texte: `Station de la même enseigne à moins de 1 km : ${doublons.map(nom).join(', ')}. Risque de cannibalisation à examiner.` })
  }
  // Services présents chez l'une, absents ou non documentés chez une autre
  const tous = [...new Set(stations.flatMap(s => s.services))]
  const ecarts = tous.filter(k => stations.some(s => !s.services.includes(k)))
  if (ecarts.length) constats.push({ ton: 'info', texte: `Services présents chez certaines stations seulement : ${ecarts.slice(0, 6).map(k => SERVICE_LABELS[k] ?? k).join(', ')}${ecarts.length > 6 ? '…' : ''}. Une absence de mention n’est pas une absence confirmée.` })
  const jamais = stations.filter(s => ageMois(s.lastVerified) === null)
  if (jamais.length) constats.push({ ton: 'info', texte: `${jamais.length === stations.length ? 'Aucune des stations comparées' : `${jamais.length} station(s) sur ${stations.length}`} n’a été vérifiée sur le terrain : les écarts peuvent venir des données, pas du terrain.` })

  return { lignes, constats, reference: reference.nom, proximites }
}
