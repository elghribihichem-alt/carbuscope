/**
 * Lien d'inscription au vivier (repris de STRATEXA). Un lien public par canal de recrutement ; seule l'empreinte du
 * jeton est en base. Les inscrits arrivent « À l'essai, à appeler » : la vérification est l'appel du responsable.
 * Réponse identique si le téléphone est déjà au vivier : la page publique ne révèle pas qui y figure.
 */
import { createHash } from 'node:crypto'
import { z } from 'zod'

export const INSCRIPTIONS_PAR_LIEN_JOUR = 300
export const LIENS_ACTIFS_MAX = 20

export function texteInscription(enseigne: string) {
  return [
    { titre: 'Qui vous inscrit', texte: `${enseigne} constitue une liste d’intervenants pour des missions ponctuelles de contrôle de stations-service.` },
    { titre: 'Ce que nous gardons', texte: 'Votre nom, votre téléphone, votre gouvernorat et votre délégation, et les gouvernorats où vous acceptez d’aller. Ni carte d’identité ni adresse.' },
    { titre: 'Pourquoi', texte: 'Pour vous appeler et vous proposer des missions. Vous restez libre de refuser. Vos informations ne sont ni vendues ni transmises à d’autres entreprises.' },
    { titre: 'Votre retrait', texte: `Vous pouvez demander à tout moment à ${enseigne} de vous retirer de la liste.` },
    { titre: 'Pendant une mission', texte: 'Si vous êtes retenu, l’application terrain vous présentera ses propres conditions, dont le relevé de votre position à certains moments.' },
  ]
}

// Lieux par code du référentiel territorial (lot R4b) : la page propose des listes, le serveur vérifie.
const codeGouv = z.string().regex(/^TN-\d{2}$/, 'Choisissez votre gouvernorat dans la liste')
export const inscriptionSchema = z.object({
  nom: z.string().trim().min(2, 'Indiquez votre nom').max(80, 'Nom trop long'),
  telephone: z.string().trim().min(8, 'Indiquez votre téléphone').max(30),
  governorateCode: codeGouv,
  delegationCode: z.string().regex(/^DIS-\d{2}-TN-\d{2}-DE-\d+$/).nullable().optional(),
  zonesCodes: z.array(codeGouv).max(24).default([]),
  accord: z.literal(true, { message: 'Cochez la case pour accepter' }),
  site: z.string().max(200).optional(), // piège à robots : champ invisible, doit rester vide
}).strict()

export const lienCreateSchema = z.object({
  libelle: z.string().trim().min(3, 'Donnez un nom au lien (ex. « Bureau de l’emploi Ariana »)').max(80),
  canal: z.enum(['SPONTANEE', 'BUREAU_EMPLOI', 'RECOMMANDATION']),
  dureeJours: z.union([z.literal(0), z.literal(30), z.literal(90)]).default(0),
}).strict()

export const lienUtilisable = (l: { actif: boolean; expireAt: Date | null } | null) => !!l && l.actif && (!l.expireAt || l.expireAt.getTime() > Date.now())
export const empreinteJeton = (j: string) => createHash('sha256').update(j).digest('hex')
