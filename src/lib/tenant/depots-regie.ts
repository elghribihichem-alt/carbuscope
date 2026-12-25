import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { platformDb } from '@/lib/db'
import { effacerPhoto } from '@/lib/stockage'
import { aujourdhui } from '@/lib/affichage'
import { semaineDEntree } from '@/lib/campagnes'
import { empreinte, nouveauJeton } from '@/lib/terrain/session'
import { propositionSchema, reponseSchema, type AccesRegie, type Depot, type EspaceSuivi, type Etat } from '@/lib/suivi-affichage'
import type { SessionUser } from '@/lib/types'
import { acteurEnseigne, AffichageError, ajouterPanneau, noterOrientation, panneauxVisibles } from './affichage'
import { espaceCampagnes, modifierCampagne } from './campagnes'
import { CatalogConflictError } from './catalog'
import { requireMatrix } from './matrix'

/** Côté enseigne : inviter une régie, contrôler ce qu'elle dépose. Jamais lu par la console. */
const photoLue = z.object({ genre: z.enum(['PRES', 'LOIN']), le: z.string(), dateLue: z.boolean(), metres: z.number().nullable() })
type Ligne = { id: string; regie: string; type: string; panneauId: string | null; faceId: string | null; donnees: unknown; aPhoto: boolean; etat: string; motif: string; creeLe: Date; traitePar: string | null }
export async function lireDepots(tenantId: string, campagneId: string, regie?: string): Promise<Depot[]> {
  const lignes: Ligne[] = await platformDb.affichageDepot.findMany({ where: { tenantId, campagneId, ...(regie === undefined ? {} : { regie }) }, orderBy: { creeLe: 'asc' } })
  return lignes.flatMap((l): Depot[] => {
    const commun = { id: l.id, regie: l.regie, etat: l.etat as Etat, motif: l.motif, creeLe: l.creeLe.toISOString(), aPhoto: l.aPhoto, traitePar: l.traitePar }
    if (l.type === 'PHOTO') { const d = photoLue.safeParse(l.donnees).data; return d ? [{ ...commun, type: 'PHOTO', panneauId: l.panneauId!, faceId: l.faceId!, ...d }] : [] }
    if (l.type === 'REPONSE') { const d = reponseSchema.safeParse(l.donnees).data; return d ? [{ ...commun, type: 'REPONSE', donnees: d }] : [] }
    const d = propositionSchema.safeParse(l.donnees).data
    return d ? [{ ...commun, type: 'PROPOSITION', donnees: d }] : []
  })
}
/** Avec la campagne partent les accès, les dépôts et leurs photos. */
export async function effacerSuivi(tenantId: string, campagneId: string) {
  const photos: { id: string }[] = await platformDb.affichageDepot.findMany({ where: { tenantId, campagneId, aPhoto: true }, select: { id: true } })
  await platformDb.$transaction([platformDb.regieAcces.deleteMany({ where: { tenantId, campagneId } }), platformDb.affichageDepot.deleteMany({ where: { tenantId, campagneId } })])
  await Promise.all(photos.map(p => effacerPhoto(tenantId, p.id)))
}

/** Le panneau est enregistré, mais la campagne a changé au même instant : l'accord tient, la face reste à ajouter. */
class FaceDansLeParc extends AffichageError { constructor() { super('La face est dans votre parc, mais la campagne vient d’être modifiée : ajoutez-la depuis le simulateur.') } }

type Acteur = SessionUser & { tenantId: string }
const journal = (a: Acteur, campagneId: string, action: string) => platformDb.tenantDataAudit.create({ data: { tenantId: a.tenantId, actorId: a.id, actorName: a.name, entityType: 'AD_CAMPAIGN', entityId: campagneId, action, before: {}, after: {} } })
async function campagneDe(actor: Acteur, id: string) {
  const c = (await espaceCampagnes(actor)).campagnes.find(x => x.id === id)
  if (!c) throw new AffichageError('Campagne introuvable dans votre espace.')
  return c
}
export async function espaceSuivi(actor: SessionUser | null, campagneId: string): Promise<EspaceSuivi> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media')
  await campagneDe(actor, campagneId)
  const lignes: { id: string; regie: string; createdAt: Date; sessionExpireAt: Date | null; codeAffiche: string | null; codeExpireAt: Date | null }[] = await platformDb.regieAcces.findMany({ where: { tenantId: actor.tenantId, campagneId, revoqueAt: null }, orderBy: { createdAt: 'desc' } }), now = new Date()
  return { jour: aujourdhui(), depots: await lireDepots(actor.tenantId, campagneId), acces: lignes.map((a): AccesRegie => ({ id: a.id, regie: a.regie, creeLe: a.createdAt.toISOString(), connectee: !!a.sessionExpireAt && a.sessionExpireAt > now, code: a.codeAffiche && a.codeExpireAt && a.codeExpireAt > now ? { valeur: a.codeAffiche, expireLe: a.codeExpireAt.toISOString() } : null })) }
}
const REVOCATION = () => ({ revoqueAt: new Date(), sessionExpireAt: null, codeHash: null, codeAffiche: null, codeExpireAt: null })
/** Le lien n'est montré qu'une fois : seule son empreinte est gardée. Un nouveau lien ferme le précédent. */
export async function inviterRegie(actor: SessionUser | null, campagneId: string, regie: string): Promise<string> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const c = await campagneDe(actor, campagneId)
  if (!regie || !c.faces.some(f => f.regie === regie)) throw new AffichageError('Cette régie n’a pas de face dans la campagne enregistrée.')
  const jeton = nouveauJeton()
  await platformDb.$transaction([
    platformDb.regieAcces.updateMany({ where: { tenantId: actor.tenantId, campagneId, regie, revoqueAt: null }, data: REVOCATION() }),
    platformDb.regieAcces.create({ data: { id: randomUUID(), tenantId: actor.tenantId, campagneId, regie, lienHash: empreinte(jeton), createdBy: actor.id } }),
  ])
  await journal(actor, campagneId, 'REGIE_INVITEE')
  return jeton
}
export async function fermerAcces(actor: SessionUser | null, campagneId: string, id: string) {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const r = await platformDb.regieAcces.updateMany({ where: { id, tenantId: actor.tenantId, campagneId, revoqueAt: null }, data: REVOCATION() })
  if (!r.count) throw new AffichageError('Cet accès est déjà fermé.')
  await journal(actor, campagneId, 'REGIE_FERMEE')
}

/** Un dépôt n'est traité qu'une fois : la condition sur l'état départage deux personnes qui répondent en même temps. */
async function marquer(actor: Acteur, campagneId: string, id: string, etat: 'ACCEPTE' | 'REFUSE', motif = '') {
  const r = await platformDb.affichageDepot.updateMany({ where: { id, tenantId: actor.tenantId, campagneId, etat: 'RECU' }, data: { etat, motif, traitePar: actor.name, traiteLe: new Date() } })
  if (!r.count) throw new AffichageError('Quelqu’un a déjà traité cet envoi : rechargez la page.')
}
export async function refuserDepot(actor: SessionUser | null, campagneId: string, id: string, motif: string) {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  await marquer(actor, campagneId, id, 'REFUSE', motif)
  await journal(actor, campagneId, 'REGIE_REFUS')
}
/** `reprendre` : écrire dans le parc de l'enseigne l'orientation que donne la régie. */
export async function accepterDepot(actor: SessionUser | null, campagneId: string, id: string, reprendre: boolean) {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const d = (await lireDepots(actor.tenantId, campagneId)).find(x => x.id === id)
  if (!d) throw new AffichageError('Envoi introuvable.')
  if (d.type === 'PROPOSITION') await requireMatrix(actor, 'media', 'create')
  await marquer(actor, campagneId, id, 'ACCEPTE')
  try {
    if (reprendre && d.type === 'REPONSE' && d.donnees.orientation) {
      const p = (await panneauxVisibles(actor)).find(x => x.id === d.donnees.panneauId)
      if (!p) throw new AffichageError('Panneau introuvable dans votre périmètre.')
      if (p.faces.find(f => f.id === d.donnees.faceId)?.orientation !== d.donnees.orientation) await noterOrientation(actor, p.id, p.origine === 'PRIVE' ? p.version : p.versionConstats, d.donnees.faceId, d.donnees.orientation)
    }
    if (d.type === 'PROPOSITION') await ajouterFaceProposee(actor, campagneId, d.regie, d.donnees)
  } catch (e) { if (!(e instanceof FaceDansLeParc)) await platformDb.affichageDepot.updateMany({ where: { id, tenantId: actor.tenantId }, data: { etat: 'RECU', traitePar: null, traiteLe: null } }); throw e }
  await journal(actor, campagneId, 'REGIE_ACCORD')
}
/** La face proposée devient un panneau repéré de l'enseigne, puis une face de la campagne, au prix de la régie. */
async function ajouterFaceProposee(actor: Acteur, campagneId: string, regie: string, d: z.infer<typeof propositionSchema>) {
  const { point, repere, largeurM, hauteurM, orientation, direction, eclairage, basM } = d
  if ((await campagneDe(actor, campagneId)).faces.length >= 300) throw new AffichageError('La campagne compte déjà 300 faces.')
  const panneauId = await ajouterPanneau(actor, { point, repere, regie, largeurM, hauteurM, faces: [{ id: 'A', orientation, direction, eclairage, basM }] }, null, d.passages)
  const { id, version, auteur: _a, modifieeLe: _m, ...data } = await campagneDe(actor, campagneId)
  try { await modifierCampagne(actor, id, version, { ...data, faces: [...data.faces, { panneauId, faceId: 'A', code: `PR-${panneauId.slice(0, 6).toUpperCase()}`, regie, prix: d.prix, de: semaineDEntree(data, aujourdhui()), a: null }] }) }
  catch (e) { if (!(e instanceof CatalogConflictError)) throw e; throw new FaceDansLeParc() }
}
export async function photoVisible(actor: SessionUser | null, id: string): Promise<string | null> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media')
  return await platformDb.affichageDepot.count({ where: { id, tenantId: actor.tenantId, aPhoto: true } }) ? actor.tenantId : null
}
