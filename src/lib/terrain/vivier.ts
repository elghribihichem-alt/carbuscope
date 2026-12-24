/**
 * Vivier des intervenants terrain (repris de STRATEXA). Données personnelles réduites au nécessaire : affecter,
 * joindre, payer. Ni CIN ni adresse. Lecture et gestion réservées au pilotage des missions (téléphones = données personnelles).
 */
import { z } from 'zod'

export const SOURCES = ['SALARIE', 'INDEPENDANT', 'BUREAU'] as const
export const SOURCE_LABEL: Record<string, string> = { SALARIE: 'Salarié de l’enseigne', INDEPENDANT: 'Indépendant', BUREAU: 'Bureau d’étude' }
export const ORIGINE_LABEL: Record<string, string> = { SAISIE: 'Saisie', IMPORT: 'Import de liste', INSCRIPTION: 'Lien d’inscription', BUREAU: 'Inscrit par un bureau' }
export const STATUTS = ['ESSAI', 'ACTIF', 'ECARTE'] as const
export const STATUT_LABEL: Record<string, string> = { ESSAI: 'À l’essai', ACTIF: 'Actif', ECARTE: 'Écarté' }
export const CANAUX = ['SPONTANEE', 'BUREAU_EMPLOI', 'RECOMMANDATION'] as const
export const CANAL_LABEL: Record<string, string> = { SPONTANEE: 'Inscription spontanée', BUREAU_EMPLOI: 'Bureau de l’emploi', RECOMMANDATION: 'Recommandation' }

/** Clé de comparaison : sans accents, sans casse, lettres et chiffres seulement. */
export const cle = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
/** Clé d'un nom de lieu : la règle commune du référentiel territorial (une seule règle dans tout le SaaS). */
export { cleLieu } from '@/lib/territoire/cle'

function chiffresTunisie(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (d.startsWith('00216')) return d.slice(5)
  if (d.startsWith('216') && d.length === 11) return d.slice(3)
  return d
}
/** « +216 98 123 456 », ou null si ce n'est pas un numéro tunisien à 8 chiffres. */
export function normaliserTelephone(raw: string): string | null {
  const d = chiffresTunisie(raw)
  return /^[2-9]\d{7}$/.test(d) ? `+216 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}` : null
}
/** 8 chiffres : clé d'unicité du téléphone dans une enseigne, quelle que soit l'écriture. */
export function cleTelephone(raw: string): string | null {
  const d = chiffresTunisie(raw)
  return /^[2-9]\d{7}$/.test(d) ? d : null
}
export function masquer(tel: string) {
  const d = tel.replace(/\D/g, '')
  return d.length >= 2 ? `•• ••• •${d.slice(-2)}` : '••'
}

const nom = z.string().trim().min(2, 'Nom trop court').max(80)
const telephone = z.string().trim().min(8, 'Téléphone trop court').max(30).refine(v => normaliserTelephone(v) !== null, 'Téléphone tunisien à 8 chiffres attendu')
// Lieux par CODE du référentiel territorial (lot R4b) : l'écran choisit dans des listes, le serveur vérifie.
const codeGouv = z.string().regex(/^TN-\d{2}$/, 'Gouvernorat inconnu du référentiel')
const codeDeleg = z.string().regex(/^DIS-\d{2}-TN-\d{2}-DE-\d+$/, 'Délégation inconnue du référentiel')
const zonesCodes = z.array(codeGouv).max(24)

export const controleurCreateSchema = z.object({
  nom, telephone, governorateCode: codeGouv,
  delegationCode: codeDeleg.nullable().optional(),
  zonesCodes: zonesCodes.default([]),
  source: z.enum(SOURCES),
  bureauId: z.string().min(1).max(40).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
}).strict().refine(d => (d.source === 'BUREAU') === !!d.bureauId, { message: 'Un intervenant de bureau d’étude doit être rattaché à un bureau (et seulement lui).', path: ['bureauId'] })

export const controleurPatchSchema = z.object({
  version: z.number().int().positive(),
  nom, telephone, governorateCode: codeGouv,
  delegationCode: codeDeleg.nullable(),
  zonesCodes,
  notes: z.string().trim().max(500).nullable(),
  disponible: z.boolean(),
  indisponibleJusquA: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  statut: z.enum(STATUTS),
  motifEcart: z.string().trim().min(3, 'Indiquez le motif').max(300).nullable(),
  aAppeler: z.boolean(),
}).partial().required({ version: true }).strict()
  .refine(d => d.statut !== 'ECARTE' || !!d.motifEcart, { message: 'Écarter un intervenant demande un motif', path: ['motifEcart'] })

export const bureauSchema = z.object({
  nom: z.string().trim().min(2).max(100),
  contactNom: z.string().trim().min(2).max(80),
  contactEmail: z.string().trim().email().max(120).nullable().optional(),
  contactTel: z.string().trim().max(30).refine(v => normaliserTelephone(v) !== null, 'Téléphone du contact : 8 chiffres tunisiens attendus').transform(v => normaliserTelephone(v)!).nullable().optional(),
  zonesCodes: zonesCodes.default([]),
  notes: z.string().trim().max(500).nullable().optional(),
  // Obligatoires (0 accepté s'il est saisi) : un tarif vide ne doit jamais devenir 0 en silence.
  primeJourMillimes: z.number({ error: 'Indiquez la prime par jour (0 accepté)' }).int().min(0).max(10_000_000),
  prixQuestionnaireMillimes: z.number({ error: 'Indiquez le prix par questionnaire (0 accepté)' }).int().min(0).max(10_000_000),
}).strict()

/** 30 500 millimes → « 30,500 DT » : trois décimales, l'usage tunisien. */
export const formatMillimes = (m: number) => `${(m / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`
/** Saisie en dinars (« 30,500 », « 30.5 », « 25 ») → millimes ; null si vide ou illisible. */
export function lireDinars(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return null
  return Math.round(Number(t) * 1000)
}
