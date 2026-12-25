/**
 * Prouver et payer (lot 16, 25/12/2026) : ce que la régie dépose, ce que l'enseigne contrôle, et l'argent que cela couvre.
 *   - Deux photos par semaine de 7 jours et par face : une de près, une de loin. La première est attendue 48 heures après la pose.
 *   - Ce que dit la régie reste « déclaré ». Seule l'enseigne rend une semaine prouvée : photos acceptées, ou affiche vue sur place.
 *   - Un constat contraire de l'enseigne l'emporte sur les photos : la face est absente cette semaine-là.
 */
import { z } from 'zod'
import { faceSchema, panneauSchema, texte, type Constat, type Panneau } from './affichage'
import { coutFace, periodeDe, remiseDe, type Campagne, type FaceRetenue } from './campagnes'

export const GENRES = { PRES: 'De près, pour lire l’affiche', LOIN: 'De loin, pour reconnaître le lieu' } as const
export type Genre = keyof typeof GENRES
export const PHOTO_MAX_OCTETS = 1_200_000
const cible = { panneauId: z.string().min(1).max(80), faceId: z.string().min(1).max(80) }
export const reponseSchema = z.object({ ...cible, disponible: z.boolean('Dites si la face est disponible.'), orientation: faceSchema.shape.orientation, eclairage: faceSchema.shape.eclairage, basM: faceSchema.shape.basM, note: texte(200) }).strict()
export type Reponse = z.infer<typeof reponseSchema>
export const photoSchema = z.object({ ...cible, genre: z.enum(['PRES', 'LOIN']), le: z.iso.date('Indiquez la date de la photo.'),
  /** La date vient-elle de la photo elle-même ? Sinon, elle est déclarée. */
  dateLue: z.boolean(), position: z.tuple([z.number().min(7).max(12.5), z.number().min(30).max(38)]).nullable() }).strict()
export type SaisiePhoto = z.infer<typeof photoSchema>
/** Une seule face par proposition : c'est elle qui se loue. */
export const propositionSchema = panneauSchema.omit({ regie: true, faces: true }).extend({ orientation: faceSchema.shape.orientation.refine(o => o !== null, 'Dites vers où regarde la face.'), direction: texte(120), eclairage: faceSchema.shape.eclairage, basM: faceSchema.shape.basM,
  passages: z.number().int().min(0).max(500_000).nullable(), prix: z.number('Indiquez un prix.').min(0).max(1_000_000), note: texte(200) }).strict()
export type Proposition = z.infer<typeof propositionSchema>

export type Etat = 'RECU' | 'ACCEPTE' | 'REFUSE'
type Commun = { id: string; regie: string; etat: Etat; motif: string; creeLe: string; aPhoto: boolean; traitePar: string | null }
/** `metres` : distance entre l'endroit où la photo a été prise et le panneau, quand la photo le dit. */
export type Photo = Commun & { type: 'PHOTO'; panneauId: string; faceId: string; genre: Genre; le: string; dateLue: boolean; metres: number | null }
export type DepotReponse = Commun & { type: 'REPONSE'; donnees: Reponse }
export type DepotProposition = Commun & { type: 'PROPOSITION'; donnees: Proposition }
export type Depot = Photo | DepotReponse | DepotProposition

export const jourDe = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const plus = (iso: string, jours: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + jours); return d.toISOString().slice(0, 10) }
export type Semaine = { rang: number; de: string; a: string; /** Dernier jour pour recevoir les photos. */ limite: string }
export const semainesDe = (debut: string | null, n: number): Semaine[] => debut ? Array.from({ length: n }, (_, rang) => { const de = plus(debut, rang * 7), a = plus(de, 6); return { rang, de, a, limite: rang ? a : plus(de, 2) } }) : []

/** Les semaines louées d'une face ; sa première preuve est attendue 48 heures après SA pose. */
export const semainesDeFace = (c: Pick<Campagne, 'debut' | 'semaines'>, f: Pick<FaceRetenue, 'de' | 'a'>): Semaine[] => { const { de, a } = periodeDe(c, f); return semainesDe(c.debut, c.semaines).filter(s => s.rang >= de && s.rang <= a).map(s => ({ ...s, limite: s.rang === de ? plus(s.de, 2) : s.a })) }

export const ETATS = {
  PROUVEE: 'Prouvée', VUE: 'Vue sur place', RECUE: 'À contrôler', ATTENDUE: 'Photos attendues', EN_RETARD: 'Sans preuve', ABSENTE: 'Absente', A_VENIR: 'À venir',
} as const
export type EtatSemaine = keyof typeof ETATS
const couvre = (s: Semaine, jour: string) => jour >= s.de && jour <= s.a
/** L'état d'une face pendant une semaine. `constats` : ceux de l'enseigne sur cette face. */
export function etatSemaine(s: Semaine, photos: Photo[], constats: Pick<Constat, 'vu' | 'le'>[], marque: string | null, jour: string): EtatSemaine {
  const vu = constats.filter(c => couvre(s, c.le)).sort((a, b) => b.le.localeCompare(a.le))[0]
  if (vu) return vu.vu === marque ? 'VUE' : 'ABSENTE'
  const siennes = photos.filter(p => couvre(s, p.le) && p.etat !== 'REFUSE'), a = (g: Genre, acceptee: boolean) => siennes.some(p => p.genre === g && (!acceptee || p.etat === 'ACCEPTE'))
  if (a('PRES', true) && a('LOIN', true)) return 'PROUVEE'
  if (a('PRES', false) && a('LOIN', false)) return 'RECUE'
  return jour < s.de ? 'A_VENIR' : jour <= s.limite ? 'ATTENDUE' : 'EN_RETARD'
}

export type Compte = { commande: number; prouve: number; aControler: number; sansPreuve: number; aVenir: number; facture: number; /** Facturé au-delà de ce qui est prouvé. */ ecart: number }
const VIDE: Compte = { commande: 0, prouve: 0, aControler: 0, sansPreuve: 0, aVenir: 0, facture: 0, ecart: 0 }
const POSTE: Record<EtatSemaine, 'prouve' | 'aControler' | 'sansPreuve' | 'aVenir'> = { PROUVEE: 'prouve', VUE: 'prouve', RECUE: 'aControler', EN_RETARD: 'sansPreuve', ABSENTE: 'sansPreuve', ATTENDUE: 'aVenir', A_VENIR: 'aVenir' }
const millime = (n: number) => Math.round(n * 1000) / 1000
export type SuiviFace = { panneauId: string; faceId: string; code: string; regie: string; cout: number; semaines: { semaine: Semaine; etat: EtatSemaine; photos: Photo[] }[]; reponse: DepotReponse | null }
/** Chaque face semaine par semaine, et les dinars de chaque régie : commandés, prouvés, sans preuve, facturés. */
export function suivre(c: Pick<Campagne, 'debut' | 'semaines' | 'faces' | 'remises' | 'factures'>, depots: Depot[], constatsDe: (panneauId: string, faceId: string) => Pick<Constat, 'vu' | 'le'>[], marque: string | null, jour: string) {
  const comptes = new Map<string, Compte>()
  const compte = (regie: string) => { let x = comptes.get(regie); if (!x) comptes.set(regie, x = { ...VIDE }); return x }
  const faces = c.faces.map((f): SuiviFace => {
    const meme = (d: { panneauId: string; faceId: string }) => d.panneauId === f.panneauId && d.faceId === f.faceId, photos = depots.filter((d): d is Photo => d.type === 'PHOTO' && meme(d)), constats = constatsDe(f.panneauId, f.faceId)
    const semaines = semainesDeFace(c, f), cout = coutFace(f.prix, periodeDe(c, f).n, remiseDe(c.remises, f.regie)), x = compte(f.regie); x.commande += cout
    const lignes = semaines.map(semaine => ({ semaine, etat: etatSemaine(semaine, photos, constats, marque, jour), photos: photos.filter(p => couvre(semaine, p.le)) }))
    if (lignes.length) for (const l of lignes) x[POSTE[l.etat]] += cout / lignes.length; else x.aVenir += cout
    return { ...f, cout, semaines: lignes, reponse: depots.filter((d): d is DepotReponse => d.type === 'REPONSE' && meme(d.donnees)).sort((a, b) => b.creeLe.localeCompare(a.creeLe))[0] ?? null }
  })
  for (const f of c.factures) compte(f.regie).facture += f.montant
  const total = { ...VIDE }
  for (const x of comptes.values()) { for (const k of ['commande', 'prouve', 'aControler', 'sansPreuve', 'aVenir', 'facture'] as const) { x[k] = millime(x[k]); total[k] = millime(total[k] + x[k]) } x.ecart = Math.max(0, millime(x.facture - x.prouve)); total.ecart = millime(total.ecart + x.ecart) }
  return { faces, regies: [...comptes].map(([regie, x]) => ({ regie, ...x })), total }
}
export type Suivi = ReturnType<typeof suivre>

/** La face proposée, lue comme un panneau de l'enseigne : l'avis se calcule avant de répondre, et la régie ne le voit pas. */
export const panneauPropose = ({ id, regie, donnees: d }: DepotProposition): Panneau => ({ id, code: 'Proposée', version: 0, origine: 'PRIVE', regie, repere: d.repere, point: d.point, gouvernorat: '', delegation: '', constats: [], versionConstats: 0,
  faces: [{ id: 'A', code: 'Proposée', orientation: d.orientation, parNous: false, direction: d.direction, eclairage: d.eclairage, basM: d.basM, largeurM: d.largeurM, hauteurM: d.hauteurM, passages: d.passages }] })
export type AccesRegie = { id: string; regie: string; creeLe: string; connectee: boolean; code: { valeur: string; expireLe: string } | null }
export type EspaceSuivi = { acces: AccesRegie[]; depots: Depot[]; jour: string }
/** Ce que voit une régie, et rien d'autre : ses faces, ses prix, ses dépôts. Jamais d'avis, de budget, de constat, de station ni d'autre régie. */
export type EspaceRegie = { enseigne: string; campagne: string; regie: string; debut: string | null; fin: string | null; jour: string
  faces: { panneauId: string; faceId: string; code: string; panneau: string; adresse: string; format: string; prix: number; remise: number; cout: number; nbSemaines: number; semaines: Semaine[]; reponse: (Reponse & { le: string }) | null; photos: Pick<Photo, 'id' | 'genre' | 'le' | 'etat' | 'motif'>[] }[]
  propositions: { id: string; repere: string; prix: number; etat: Etat; motif: string; le: string }[] }
