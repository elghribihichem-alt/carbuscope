/**
 * Affichage urbain (25/12/2026) : les panneaux, les stations autour, et ce qu'on y a vu affiché.
 *   - Le support est le panneau ; la face est ce qui se loue (décision de l'utilisateur, 23/12/2026).
 *   - Panneaux communs : livrés par la régie, complétés dans la console. Panneaux repérés : notés par une enseigne, chez elle seulement.
 *   - Un constat dit ce qu'une personne a vu sur un panneau. Il reste toujours chez l'enseigne.
 * Les passages viennent de la régie : ils ne sont ni mesurés, ni additionnés. Aucune audience n'est calculée.
 */
import { z } from 'zod'
import { contientPersonnel } from './registre-terrain'
import { NETWORK_BRANDS } from './station-statistics'
import { distance, kmEntre, mesurables, type Point, type StationCarte } from './stations-carte'

export const ORIENTATIONS = { N: 'le nord', NE: 'le nord-est', E: 'l’est', SE: 'le sud-est', S: 'le sud', SO: 'le sud-ouest', O: 'l’ouest', NO: 'le nord-ouest' } as const
export type Orientation = keyof typeof ORIENTATIONS
export const ECLAIRAGES = { OUI: 'Éclairé', SOLAIRE: 'Éclairé, solaire', NON: 'Non éclairé' } as const
export type Eclairage = keyof typeof ECLAIRAGES
export const RAYONS = [0.5, 1, 2, 3] as const

export type Face = { id: string; code: string; orientation: Orientation | null; /** L'enseigne a noté elle-même l'orientation d'un panneau commun. */ parNous: boolean; direction: string; eclairage: Eclairage | null; basM: number | null; largeurM: number | null; hauteurM: number | null; passages: number | null }
/** Ce qui est vu : une enseigne du référentiel, un autre annonceur, rien, ou plus de panneau. */
export const HORS_ENSEIGNE = { AUTRE: 'Autre annonceur', VIDE: 'Face vide', RETIRE: 'Panneau retiré' } as const
export type Constat = { id: string; faceId: string; vu: string; sujet: string; le: string; note: string; auteur: string }
export type Panneau = {
  id: string; code: string; version: number; origine: 'COMMUN' | 'PRIVE'; regie: string; repere: string; point: Point; gouvernorat: string; delegation: string; faces: Face[]
  /** Constats de l'enseigne, du plus récent au plus ancien ; toujours vide dans la console. */
  constats: Constat[]; versionConstats: number
}
export type EspaceAffichage = { enseigne: string; marque: string | null; panneaux: Panneau[]; stations: StationCarte[]; stationsDisponibles: boolean; droits: { creer: boolean; modifier: boolean; supprimer: boolean; exporter: boolean } }

const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })
export const texte = (max: number, min = 0, dire = '') => z.string().trim().min(min, dire).max(max, `${max} caractères au plus.`).refine(t => !contientPersonnel(t), 'Pas de numéro de téléphone ni de plaque : on note un lieu, jamais une personne.')
const metres = (max: number) => z.number().positive('Indiquez une mesure en mètres.').max(max, `${max} m au plus.`).nullable()
const point = z.tuple([z.number().min(7).max(12.5), z.number().min(30).max(38)], 'Placez le panneau sur la carte ou collez sa position.')
export const faceSchema = z.object({ id: z.string().min(1).max(80), orientation: z.enum(Object.keys(ORIENTATIONS) as [Orientation]).nullable(), direction: texte(120), eclairage: z.enum(Object.keys(ECLAIRAGES) as [Eclairage]).nullable(), basM: z.number().min(0).max(30, '30 m au plus.').nullable() }).strict()
export type SaisieFace = z.infer<typeof faceSchema>
/** Panneau repéré par une enseigne : une ou deux faces, A et B. */
export const panneauSchema = z.object({
  point, repere: texte(160, 3, 'Décrivez le lieu en quelques mots (3 caractères au moins).'), regie: texte(80), largeurM: metres(30), hauteurM: metres(20),
  faces: z.array(faceSchema).min(1).max(2).refine(f => f.every((x, i) => x.id === 'AB'[i]), 'Faces attendues : A, puis B.'),
}).strict()
export type SaisiePanneau = z.infer<typeof panneauSchema>
export const constatSchema = z.object({
  faceId: z.string().min(1).max(80), vu: z.enum([...Object.keys(NETWORK_BRANDS), ...Object.keys(HORS_ENSEIGNE)] as [string], 'Dites ce qui est affiché.'), sujet: texte(80), note: texte(300),
  le: z.iso.date('Indiquez la date du constat.').refine(d => d <= aujourdhui(), 'La date du constat est dans le futur.').refine(d => d >= '2020-01-01', 'Date trop ancienne.'),
}).strict()
export type SaisieConstat = z.infer<typeof constatSchema>
export const ajoutSchema = z.object({ panneau: panneauSchema, constat: constatSchema.nullable() }).strict()
const cible = { id: z.string().min(1).max(80), version: z.number().int().min(0) }
export const modificationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('FICHE'), ...cible, data: panneauSchema }).strict(),
  z.object({ action: z.literal('CONSTAT'), ...cible, data: constatSchema }).strict(),
  z.object({ action: z.literal('ORIENTATION'), ...cible, faceId: z.string().min(1).max(80), orientation: faceSchema.shape.orientation }).strict(),
  z.object({ action: z.literal('RETIRER_CONSTAT'), ...cible, constatId: z.string().min(1).max(80) }).strict(),
])
/** Console : ce que la régie n'a pas livré, ou qu'il faut corriger. La livraison d'origine n'est jamais réécrite. */
export const correctionSchema = z.object({ ...cible, point, faces: z.array(faceSchema).min(1).max(4) }).strict()
export type Correction = z.infer<typeof correctionSchema>

export const direVu = (vu: string) => Object.hasOwn(HORS_ENSEIGNE, vu) ? HORS_ENSEIGNE[vu as keyof typeof HORS_ENSEIGNE] : NETWORK_BRANDS[vu as keyof typeof NETWORK_BRANDS] ?? vu
export const direConstat = (c: Constat) => [direVu(c.vu), c.sujet].filter(Boolean).join(' · ')
export const direFormat = (f: Pick<Face, 'largeurM' | 'hauteurM'>) => f.largeurM && f.hauteurM ? `${String(f.largeurM).replace('.', ',')} × ${String(f.hauteurM).replace('.', ',')} m` : ''
export const formatDe = (p: Panneau) => direFormat(p.faces[0])
/** Le dernier constat de chaque face ; ce qui a été vu avant n'est plus affiché. */
export const affichesActuelles = (p: Panneau) => p.faces.flatMap(f => p.constats.find(c => c.faceId === f.id) ?? [])
/** Ce qui manque à une face avant tout avis sur son utilité. */
export const manquesDe = (f: Face) => [!f.orientation && 'orientation', !f.direction && 'direction', f.eclairage === null && 'éclairage', f.basM === null && 'hauteur'].filter((x): x is string => Boolean(x))

export type Proche = { station: StationCarte; km: number }
/** Stations ouvertes, à position sûre, autour d'un panneau : à vol d'oiseau, sans tenir compte du sens de la route. */
export function stationsAutour(p: Pick<Panneau, 'point'>, stations: StationCarte[]) {
  const proches = mesurables(stations).map((station): Proche => ({ station, km: kmEntre(p.point, station.point!) })).sort((a, b) => a.km - b.km)
  const notre = proches.find(x => x.station.own) ?? null, concurrent = proches.find(x => !x.station.own) ?? null
  return { proches, notre, concurrent, avantNous: notre ? proches.filter(x => !x.station.own && x.km < notre.km) : [] }
}
export type Voisinage = '' | 'NOTRE' | 'CONCURRENT_SEUL' | 'AUCUNE'
export const VOISINAGES: Record<Exclude<Voisinage, ''>, string> = { NOTRE: 'Une de nos stations', CONCURRENT_SEUL: 'Seulement des concurrents', AUCUNE: 'Aucune station' }
export function voisinage({ proches }: ReturnType<typeof stationsAutour>, rayon: number): Exclude<Voisinage, ''> {
  const dedans = proches.filter(x => x.km <= rayon)
  return dedans.some(x => x.station.own) ? 'NOTRE' : dedans.length ? 'CONCURRENT_SEUL' : 'AUCUNE'
}
export type VuFiltre = '' | 'NOUS' | 'CONCURRENT' | 'JAMAIS'
export const vuCorrespond = (p: Panneau, f: VuFiltre, marque: string | null) => {
  const vus = affichesActuelles(p).map(c => c.vu)
  return !f || (f === 'JAMAIS' ? !vus.length : f === 'NOUS' ? marque !== null && vus.includes(marque) : vus.some(v => v !== marque && Object.hasOwn(NETWORK_BRANDS, v)))
}

