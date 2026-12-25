/**
 * Mouvements du marché (25/12/2026) : qui ouvre, ferme, rénove ou change d'enseigne. Une lecture, pas un second registre :
 *   - une station du référentiel : le mouvement vient du journal des stations (StationEvent), le même que celui de sa fiche ;
 *   - une station pas encore recensée (nouvelle, ou en construction) : l'enseigne la note ici. Elle n'entre dans aucun calcul tant que
 *     BLACK BARIL ne l'a pas ajoutée au référentiel.
 * Une seule personne suffit pour noter, la trace garde qui et quand (décision de l'utilisateur, 25/12/2026).
 */
import { z } from 'zod'
import { enCsv } from './csv'
import { contientPersonnel } from './registre-terrain'
import type { Point, StationCarte } from './stations-carte'

export const TYPES = {
  FERMETURE: { libelle: 'Fermeture', couleur: '#9b2c2c', signe: 'M7 7l10 10M17 7L7 17' },
  TRAVAUX: { libelle: 'Travaux', couleur: '#b26a12', signe: 'M12 6v7M12 17v.5' },
  REOUVERTURE: { libelle: 'Réouverture', couleur: '#1d6b45', signe: 'M6.5 12.5l3.5 3.5 7.5-8' },
  REPRISE: { libelle: 'Changement d’enseigne', couleur: '#3d4f8a', signe: 'M6 9.5h11l-3-3M18 14.5H7l3 3' },
  OUVERTURE: { libelle: 'Nouvelle station', couleur: '#0f7d8c', signe: 'M12 6.5v11M6.5 12h11' },
  CHANTIER: { libelle: 'Station en construction', couleur: '#5f6b78', signe: 'M7.5 12h.5M12 12h.5M16.5 12h.5' },
} as const
export type TypeMouvement = keyof typeof TYPES
export const ORDRE = Object.keys(TYPES) as TypeMouvement[]
/** Sur une station du référentiel : l'état écrit dans le journal. */
export const ETAT_JOURNAL = { FERMETURE: 'CLOSED', TRAVAUX: 'RENOVATION', REOUVERTURE: 'ACTIVE', REPRISE: 'BRAND_CHANGE' } as const
export type TypeStation = keyof typeof ETAT_JOURNAL
export const surStation = (t: TypeMouvement): t is TypeStation => Object.hasOwn(ETAT_JOURNAL, t)
export const SOURCES = { TERRAIN: 'Constat terrain', APPEL: 'Appel ou contact', MISSION: 'Mission terrain', DOCUMENT: 'Document', AUTRE: 'Autre' } as const
export type Source = keyof typeof SOURCES
/** Station que BLACK BARIL ajoute au référentiel : elle n'avait pas d'état avant. */
export const ABSENTE = 'ABSENTE'

const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })
const texte = (max: number, min = 0) => z.string().trim().min(min, 'Décrivez le lieu en quelques mots (3 caractères au moins).').max(max)
  .refine(t => !contientPersonnel(t), 'Pas de numéro de téléphone ni de plaque : on note un lieu, jamais une personne.')
const jour = z.iso.date('Indiquez la date du constat.').refine(d => d <= aujourdhui(), 'La date du constat est dans le futur.').refine(d => d >= '2000-01-01', 'Date trop ancienne.')
export const ENSEIGNES = ['agil', 'shell', 'ola', 'staroil', 'totalenergies'] as const
export const nouveauSchema = z.object({
  type: z.enum(['OUVERTURE', 'CHANTIER']), enseigne: z.enum(ENSEIGNES).nullable(), repere: texte(120, 3), note: texte(300), le: jour, source: z.enum(Object.keys(SOURCES) as [Source]),
  point: z.tuple([z.number().min(7).max(12.5), z.number().min(30).max(38)], 'Placez la station sur la carte ou collez sa position.'),
}).strict()
export type Nouveau = z.infer<typeof nouveauSchema>
export const noteStationSchema = z.object({ le: jour, source: z.enum(Object.keys(SOURCES) as [Source]), note: texte(300) })
const cible = { id: z.string().min(1).max(80), version: z.number().int().min(0) }
export const modificationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('FICHE'), ...cible, data: nouveauSchema }).strict(), z.object({ action: z.literal('PROPOSER'), ...cible }).strict(),
  z.object({ action: z.literal('ANNULER'), ...cible }).strict(),
])
export const decisionSchema = z.object({ enseigneId: z.string().min(1).max(80), ...cible, accepter: z.boolean(), nom: texte(120).optional(), enseigne: z.enum(ENSEIGNES).optional() }).strict()

/** Une ligne du journal des stations. */
export type Evenement = { id: string; stationId: string; commun: boolean; avant: string; apres: string; enseigneAvant: string | null; enseigneApres: string | null; le: string; source: string; note: string; auteur: string; creeLe: string }
export type Changement = { type: TypeMouvement; evenement: Evenement }

function typeDe(avant: string, apres: string): TypeMouvement | null {
  if (apres === 'BRAND_CHANGE') return 'REPRISE'
  if (avant === apres) return null
  if (apres === 'CLOSED') return 'FERMETURE'
  if (apres === 'RENOVATION') return 'TRAVAUX'
  if (apres === 'PROJECT') return 'CHANTIER'
  if (apres !== 'ACTIVE') return null
  // Un état inconnu devenu « ouverte » est un contrôle, pas un mouvement.
  return avant === 'CLOSED' || avant === 'RENOVATION' ? 'REOUVERTURE' : avant === 'PROJECT' || avant === ABSENTE ? 'OUVERTURE' : null
}
/**
 * Les changements réels d'un journal. Les lignes d'une même station, d'une même portée et d'une même date de constat n'en font qu'une : le
 * premier état avant, le dernier après. Le journal ne s'efface pas : c'est ainsi qu'une erreur corrigée à la même date disparaît.
 */
export function changements(evenements: Evenement[]): Changement[] {
  const groupes = new Map<string, Evenement[]>()
  for (const e of [...evenements].sort((a, b) => a.creeLe.localeCompare(b.creeLe))) {
    const cle = `${e.commun ? '' : 'enseigne'}|${e.stationId}|${e.le}`
    groupes.set(cle, [...groupes.get(cle) ?? [], e])
  }
  return [...groupes.values()].flatMap((g): Changement[] => {
    const premier = g[0], dernier = g[g.length - 1], reprises = g.filter(e => e.apres === 'BRAND_CHANGE')
    // Reprise suivie de son retour : la station est revenue à sa première enseigne.
    if (reprises.length > 1 && reprises[0].enseigneAvant === reprises[reprises.length - 1].enseigneApres) return []
    const type = typeDe(premier.avant, dernier.apres)
    return type ? [{ type, evenement: { ...dernier, avant: premier.avant, enseigneAvant: reprises[0]?.enseigneAvant ?? null } }] : []
  })
}

export type Proposition = 'PROPOSE' | 'RETENU' | 'REFUSE'
export type Mouvement = {
  id: string; version: number; type: TypeMouvement; station: StationCarte | null
  /** Nom de la station, ou repère d'une station pas encore recensée. */
  nom: string; enseigne: string | null; enseigneNom: string; enseigneAvant: string | null; avant: string | null; point: Point | null
  gouvernorat: string; delegation: string | null; le: string; source: Source; note: string; auteur: string
  /** COMMUN : référentiel BLACK BARIL, vu de toutes les enseignes ; PRIVE : à l'enseigne seule. */
  origine: 'COMMUN' | 'PRIVE'; proposition: Proposition | null
}
export type EspaceMouvements = {
  enseigne: string; mouvements: Mouvement[]; stations: StationCarte[]
  droits: { noterStation: boolean; noterNouvelle: boolean; modifier: boolean; supprimer: boolean; exporter: boolean }
  empechement: 'STATIONS' | null
}
/** Ce que la console reçoit : ni la note, ni l'auteur. */
export type Proposee = Pick<Mouvement, 'id' | 'version' | 'type' | 'nom' | 'enseigne' | 'enseigneNom' | 'point' | 'gouvernorat' | 'delegation' | 'le' | 'source'> & { enseigneId: string; proposePar: string; stationCode: string | null; etatActuel: string | null }

/**
 * Le référentiel l'emporte : le même fait, noté par une enseigne et établi par BLACK BARIL à moins de 90 jours, ne se compte qu'une fois.
 * Une station notée puis retenue est désormais une station du référentiel, avec son propre mouvement.
 */
export const sansDoublons = (liste: Mouvement[]) => {
  const meme = (a: Mouvement, b: Mouvement) => a.type === b.type && a.station?.id === b.station?.id && a.enseigne === b.enseigne && Math.abs(Date.parse(a.le) - Date.parse(b.le)) <= 90 * 864e5
  return liste.filter(m => m.origine === 'COMMUN' || (m.station ? !liste.some(x => x.origine === 'COMMUN' && meme(x, m)) : m.proposition !== 'RETENU'))
}
export const trier = (liste: Mouvement[]) => [...liste].sort((a, b) => b.le.localeCompare(a.le) || a.nom.localeCompare(b.nom, 'fr'))

export const PERIODES = { 30: '30 derniers jours', 90: '90 derniers jours', 365: '12 derniers mois', 0: 'Toutes les dates' } as const
export type Filtres = { gouvernorat: string; type: TypeMouvement | ''; enseigne: string; jours: number }
export function filtrer(liste: Mouvement[], f: Filtres, reference = aujourdhui()): Mouvement[] {
  const debut = f.jours ? new Date(Date.parse(reference) - f.jours * 864e5).toISOString().slice(0, 10) : ''
  return liste.filter(m => (!f.gouvernorat || m.gouvernorat === f.gouvernorat) && (!f.type || m.type === f.type) && (!f.enseigne || m.enseigne === f.enseigne) && m.le >= debut)
}

export const ETATS: Record<string, string> = { ACTIVE: 'Ouverte', CLOSED: 'Fermée', RENOVATION: 'En travaux', PROJECT: 'En construction', UNKNOWN: 'État inconnu', BRAND_CHANGE: 'Reprise', [ABSENTE]: 'Pas encore recensée' }
export const PROPOSITIONS: Record<Proposition, string> = { PROPOSE: 'Proposé à BLACK BARIL, réponse attendue', RETENU: 'Retenu par BLACK BARIL', REFUSE: 'Non retenu par BLACK BARIL' }
export const direAvant = (m: Mouvement) => m.type === 'REPRISE' ? m.enseigneAvant ?? '' : m.avant ? ETATS[m.avant] ?? m.avant : ''
export const mouvementsCsv = (liste: Mouvement[], nom: (code: string) => string) => enCsv([
  ['Constaté le', 'Mouvement', 'Station ou repère', 'Code', 'Enseigne', 'Avant', 'Gouvernorat', 'Délégation', 'Latitude', 'Longitude', 'Source', 'Note', 'Origine'],
  ...liste.map(m => [m.le, TYPES[m.type].libelle, m.nom, m.station?.code ?? '', m.enseigneNom, direAvant(m), nom(m.gouvernorat), m.delegation ? nom(m.delegation) : '', m.point?.[1] ?? '', m.point?.[0] ?? '', SOURCES[m.source], m.note, m.origine === 'COMMUN' ? 'Référentiel BLACK BARIL' : 'Votre enseigne seulement']),
])
