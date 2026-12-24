import { z } from 'zod'
import { compterConcurrents, RAYON_PROCHE_KM } from './proximite-stations'
import { SITUATION_CODES, SITUATIONS, lireSituation, situationConfirmee, type Situation } from './situation'
import type { StationSource } from './station-source'

/**
 * Classe A à D (24/12/2026). La situation est un fait commun ; la classe est un choix PRIVÉ : la même station peut être
 * A chez une enseigne et C chez une autre. Elle est calculée dès que la moitié des poids est mesurable, sans attendre avis
 * ni contrôles, et l'enseigne peut l'imposer avec un motif daté.
 */
export const CLASSES = ['A', 'B', 'C', 'D'] as const
export type Classe = typeof CLASSES[number]
export const CRITERES = {
  situation: { libelle: 'Situation', aide: 'Points réglés plus bas, pour chaque situation' },
  concurrence: { libelle: 'Concurrence proche', aide: `Points réglés plus bas, selon le nombre de concurrents à moins de ${RAYON_PROCHE_KM} km` },
  services: { libelle: 'Services', aide: 'Part des 6 familles de services relevées sur la station' },
  population: { libelle: 'Population de la délégation', aide: '100 à partir du seuil réglé plus bas (INS 2024), en proportion en dessous' },
} as const
export type Critere = keyof typeof CRITERES
export const CRITERE_CODES = Object.keys(CRITERES) as Critere[]

/** Un service non relevé ne compte pas : compléter la fiche peut faire monter la classe, jamais l'inverse. */
export const FAMILLES_SERVICES: Record<string, readonly string[]> = {
  Boutique: ['boutique'],
  Restauration: ['cafe', 'restaurant', 'restauration', 'boulangerie'],
  Lavage: ['lavage', 'lavage_jet'],
  Entretien: ['vidange', 'atelier', 'mecanicien', 'pneumatique', 'gonflage', 'diagnostic'],
  'Gaz et recharge': ['gaz_bouteille', 'gpl', 'recharge'],
  'Cartes et paiement': ['carte_carburant', 'paiement_cb', 'paiement_mobile', 'paiement_pompe'],
}
const NB_FAMILLES = Object.keys(FAMILLES_SERVICES).length
const POIDS_MINIMUM = 50
/** Points pour 0, 1, 2, 3, 4, puis 5 concurrents et plus. L'enseigne décide si un voisin fait perdre ou gagner de la valeur. */
export const CONCURRENTS = ['Aucun', '1', '2', '3', '4', '5 et plus'] as const
const POINTS_CONCURRENTS = [100, 90, 80, 70, 60, 50], POPULATION_PLEINE = 60_000

const note = z.number().int().min(0).max(100)
const parCle = <K extends string, V extends z.ZodType>(cles: readonly K[], valeur: V) => z.object(Object.fromEntries(cles.map(c => [c, valeur])) as Record<K, V>).strict()
export const grilleSchema = z.object({
  poids: parCle(CRITERE_CODES, note), points: parCle(SITUATION_CODES, note),
  // Valeurs de départ pour une grille enregistrée avant l'ouverture de ces deux réglages.
  concurrents: z.array(note).length(CONCURRENTS.length).default(POINTS_CONCURRENTS), populationPleine: z.number().int().min(1_000).max(1_000_000).default(POPULATION_PLEINE),
  seuils: parCle(['A', 'B', 'C'] as const, z.number().int().min(1).max(100)), noms: parCle(CLASSES, z.string().trim().min(1).max(20)),
}).strict()
  .refine(g => CRITERE_CODES.reduce((t, c) => t + g.poids[c], 0) === 100, 'Le total des poids doit faire 100.')
  .refine(g => g.seuils.A > g.seuils.B && g.seuils.B > g.seuils.C, 'Les seuils doivent descendre de A à C.')
  .refine(g => new Set(CLASSES.map(c => g.noms[c].toLowerCase())).size === CLASSES.length, 'Chaque classe doit avoir son propre nom.')
export type Grille = z.infer<typeof grilleSchema>
export const GRILLE_DEPART: Grille = {
  poids: { situation: 40, concurrence: 25, services: 20, population: 15 },
  points: { AUTOROUTE: 100, PORTE_DE_VILLE: 85, CENTRE_VILLE: 75, GRANDE_ROUTE: 60, QUARTIER: 45, VILLAGE: 25 },
  concurrents: POINTS_CONCURRENTS,
  populationPleine: POPULATION_PLEINE,
  seuils: { A: 80, B: 65, C: 50 },
  noms: { A: 'Phare', B: 'Pilier', C: 'Relais', D: 'Appoint' },
}

export const impositionSchema = z.object({ classe: z.enum(CLASSES), motif: z.string().trim().min(5).max(300) }).strict()
export type Imposition = z.infer<typeof impositionSchema> & { par: string; le: string }

/** Ce que l'on sait mesurer d'une station ; null = non mesurable, jamais zéro. */
export type Mesures = { situation: Situation | null; situationConfirmee: boolean; concurrents: number | null; familles: number | null; population: number | null }
export type StationClassification = { category: Classe; nom: string; score: number | null; provisoire: boolean; imposee: boolean }
export type Calcul = { notes: Record<Critere, number | null>; score: number | null; classe: Classe | null; provisoire: boolean }

type StationMesurable = {
  id: string; lat: number; lng: number; brandSlug: string | null; status: string; territoryCheck?: string | null; source?: StationSource
  services: string[]; situation?: string | null; situationEtat?: string | null; delegationCode?: string | null
}
const familles = (s: StationMesurable) => Object.values(FAMILLES_SERVICES).filter(f => f.some(x => s.services.includes(x) || s.source?.serviceKnowledge?.[x] === true)).length

/** À appeler sur TOUT le réseau de l'enseigne, avant le filtre du périmètre : la classe ne dépend pas de la personne qui regarde. */
export function mesurer(stations: StationMesurable[], populations: Record<string, number>): Map<string, Mesures> {
  const concurrents = compterConcurrents(stations)
  return new Map(stations.map(s => [s.id, {
    situation: lireSituation(s), situationConfirmee: situationConfirmee(s), concurrents: concurrents.get(s.id) ?? null,
    familles: familles(s) || null, population: (s.delegationCode && populations[s.delegationCode]) || null,
  }]))
}

export function calculer(m: Mesures, g: Grille): Calcul {
  const notes: Calcul['notes'] = {
    situation: m.situation ? g.points[m.situation] : null,
    concurrence: m.concurrents === null ? null : g.concurrents[Math.min(m.concurrents, CONCURRENTS.length - 1)],
    services: m.familles === null ? null : 100 * m.familles / NB_FAMILLES,
    population: m.population === null ? null : Math.min(100, 100 * m.population / g.populationPleine),
  }
  const mesures = CRITERE_CODES.filter(c => g.poids[c] > 0 && notes[c] !== null), poids = mesures.reduce((t, c) => t + g.poids[c], 0)
  const score = poids < POIDS_MINIMUM ? null : Math.round(mesures.reduce((t, c) => t + notes[c]! * g.poids[c], 0) / poids * 10) / 10
  const classe = score === null ? null : score >= g.seuils.A ? 'A' : score >= g.seuils.B ? 'B' : score >= g.seuils.C ? 'C' : 'D'
  return { notes, score, classe, provisoire: poids < 100 || (g.poids.situation > 0 && !m.situationConfirmee) }
}

export function classer(m: Mesures, g: Grille, imposition?: Pick<Imposition, 'classe'> | null): StationClassification | null {
  const c = calculer(m, g), category = imposition?.classe ?? c.classe
  return category ? { category, nom: g.noms[category], score: c.score, provisoire: !imposition && c.provisoire, imposee: !!imposition } : null
}

/** Phrases des mesures, pour la fiche. */
export function lireMesure(critere: Critere, m: Mesures): string {
  switch (critere) {
    case 'situation': return m.situation ? `${SITUATIONS[m.situation].libelle}${m.situationConfirmee ? '' : ' (à confirmer)'}` : 'À établir'
    case 'concurrence': return m.concurrents === null ? 'Position à relever' : m.concurrents === 0 ? 'Aucun concurrent à moins de 2 km' : `${m.concurrents} concurrent${m.concurrents > 1 ? 's' : ''} à moins de 2 km`
    case 'services': return m.familles === null ? 'Aucun service relevé' : `${m.familles} famille${m.familles > 1 ? 's' : ''} sur ${NB_FAMILLES}`
    case 'population': return m.population === null ? 'Délégation à établir' : `${m.population.toLocaleString('fr-FR')} habitants`
  }
}

type Classee = { classification?: StationClassification | null }
export const libelleClasse = (s: Classee) => s.classification ? `${s.classification.category} · ${s.classification.nom}` : 'Non classée'
export function detailClasse(s: Classee): string {
  const c = s.classification
  if (!c) return 'Pas assez de mesures pour classer la station : complétez sa fiche ou imposez une classe'
  return [c.score === null ? '' : `${c.score.toLocaleString('fr-FR')}/100`, c.imposee ? 'classe imposée par votre enseigne' : c.provisoire ? 'provisoire : une mesure manque ou la situation reste à confirmer' : ''].filter(Boolean).join(' · ')
}
export const origineClasse = ({ classification: c }: Classee) => !c ? '' : c.imposee ? 'Imposée' : c.provisoire ? 'Calculée, provisoire' : 'Calculée'
/** Noms choisis par l'enseigne, lus dans les stations déjà chargées. */
export function nomsDesClasses(stations: readonly Classee[] | null | undefined): Record<Classe, string> {
  const noms = { ...GRILLE_DEPART.noms }
  for (const s of stations ?? []) if (s.classification) noms[s.classification.category] = s.classification.nom
  return noms
}
