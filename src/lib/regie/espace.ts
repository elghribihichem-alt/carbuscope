import { randomUUID } from 'node:crypto'
import { aujourdhui, formatDe, type Panneau } from '@/lib/affichage'
import { coutFace, finDe, periodeDe, remiseDe, type Campagne } from '@/lib/campagnes'
import { platformDb } from '@/lib/db'
import { kmEntre } from '@/lib/stations-carte'
import { effacerPhoto, garderPhoto } from '@/lib/stockage'
import { semainesDeFace, type EspaceRegie, type Photo, type Proposition, type Reponse, type SaisiePhoto } from '@/lib/suivi-affichage'
import { AffichageError, panneauxPourRegie } from '@/lib/tenant/affichage'
import { lireCampagne } from '@/lib/tenant/campagnes'
import { lireDepots } from '@/lib/tenant/depots-regie'
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { TerrainError } from '@/lib/terrain/session'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import { journalRegie, type RegieCtx } from './acces'

/** Garde-fous : une régie dépose pour une campagne, elle ne remplit pas un disque. */
const PHOTOS_PAR_SEMAINE = 6, PROPOSITIONS_EN_ATTENTE = 40, REPONSES_PAR_FACE = 20

async function campagneDe(ctx: RegieCtx): Promise<Campagne> {
  const ligne = await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: ctx.tenantId, entityType: 'AD_CAMPAIGN', entityId: ctx.campagneId } } }), c = ligne && lireCampagne(ligne)
  if (!c) throw new TerrainError(404, 'Cette campagne n’existe plus.', 'REVOQUE')
  return c
}
const siennes = (c: Campagne, ctx: RegieCtx) => c.faces.filter(f => f.regie === ctx.regie)
function saFace(c: Campagne, ctx: RegieCtx, d: { panneauId: string; faceId: string }) {
  const f = siennes(c, ctx).find(x => x.panneauId === d.panneauId && x.faceId === d.faceId)
  if (!f) throw new AffichageError('Cette face n’est pas dans la demande de l’enseigne.')
  return f
}

export async function espaceRegie(ctx: RegieCtx): Promise<EspaceRegie> {
  const c = await campagneDe(ctx), [enseigne, panneaux, depots, { noms }] = await Promise.all([platformDb.brand.findUnique({ where: { id: ctx.tenantId }, select: { name: true } }), panneauxPourRegie(ctx.tenantId), lireDepots(ctx.tenantId, ctx.campagneId, ctx.regie), nomsEnseigne(ctx.tenantId)])
  const parId = new Map(panneaux.map(p => [p.id, p])), nom = (code: string) => noms.get(code) ?? '', adresse = (p: Panneau) => [p.repere, nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', ')
  return {
    enseigne: enseigne?.name ?? '', campagne: c.nom, regie: ctx.regie, debut: c.debut, fin: finDe(c.debut, c.semaines), jour: aujourdhui(),
    faces: siennes(c, ctx).map(f => {
      const p = parId.get(f.panneauId), meme = (d: { panneauId: string; faceId: string }) => d.panneauId === f.panneauId && d.faceId === f.faceId, remise = remiseDe(c.remises, f.regie), r = depots.filter(d => d.type === 'REPONSE' && meme(d.donnees)).sort((a, b) => b.creeLe.localeCompare(a.creeLe))[0]
      return { panneauId: f.panneauId, faceId: f.faceId, code: f.code, panneau: p?.code ?? '', adresse: p ? adresse(p) : '', format: p ? formatDe(p) : '', prix: f.prix, remise, cout: coutFace(f.prix, periodeDe(c, f).n, remise), nbSemaines: periodeDe(c, f).n, semaines: semainesDeFace(c, f),
        reponse: r?.type === 'REPONSE' ? { ...r.donnees, le: r.creeLe } : null, photos: depots.filter((d): d is Photo => d.type === 'PHOTO' && meme(d)).map(({ id, genre, le, etat, motif }) => ({ id, genre, le, etat, motif })) }
    }),
    propositions: depots.flatMap(d => d.type === 'PROPOSITION' ? [{ id: d.id, repere: d.donnees.repere, prix: d.donnees.prix, etat: d.etat, motif: d.motif, le: d.creeLe }] : []),
  }
}

type Ecrit = { type: 'REPONSE' | 'PHOTO' | 'PROPOSITION'; panneauId?: string; faceId?: string; donnees: object }
/** La photo est gardée d'abord : une ligne en base a donc toujours son fichier. */
async function deposer(ctx: RegieCtx, d: Ecrit, photo: Uint8Array | null) {
  const id = randomUUID()
  if (photo) await garderPhoto(ctx.tenantId, id, photo)
  try { await platformDb.affichageDepot.create({ data: { id, tenantId: ctx.tenantId, campagneId: ctx.campagneId, regie: ctx.regie, type: d.type, panneauId: d.panneauId ?? null, faceId: d.faceId ?? null, donnees: d.donnees, aPhoto: !!photo } }) }
  catch (e) { if (photo) await effacerPhoto(ctx.tenantId, id); throw e }
  await journalRegie(ctx, `REGIE_${d.type}`)
  return id
}
const compter = (ctx: RegieCtx, where: object): Promise<number> => platformDb.affichageDepot.count({ where: { tenantId: ctx.tenantId, campagneId: ctx.campagneId, regie: ctx.regie, ...where } })

export async function repondreFace(ctx: RegieCtx, d: Reponse) {
  saFace(await campagneDe(ctx), ctx, d)
  if (await compter(ctx, { type: 'REPONSE', panneauId: d.panneauId, faceId: d.faceId }) >= REPONSES_PAR_FACE) throw new AffichageError('Trop de réponses pour cette face : contactez l’enseigne.')
  return deposer(ctx, { type: 'REPONSE', panneauId: d.panneauId, faceId: d.faceId, donnees: d }, null)
}
export async function deposerPhoto(ctx: RegieCtx, d: SaisiePhoto, photo: Uint8Array) {
  const c = await campagneDe(ctx), face = saFace(c, ctx, d), semaine = semainesDeFace(c, face).find(s => d.le >= s.de && d.le <= s.a)
  if (!c.debut) throw new AffichageError('L’enseigne n’a pas encore fixé la date de début.')
  if (!semaine || d.le > aujourdhui()) throw new AffichageError('La date de la photo est en dehors des semaines louées pour cette face.')
  const faites = (await lireDepots(ctx.tenantId, ctx.campagneId, ctx.regie)).filter(x => x.type === 'PHOTO' && x.panneauId === d.panneauId && x.faceId === d.faceId && x.le >= semaine.de && x.le <= semaine.a)
  if (faites.length >= PHOTOS_PAR_SEMAINE) throw new AffichageError(`${PHOTOS_PAR_SEMAINE} photos au plus par face et par semaine.`)
  const panneau = d.position && (await panneauxPourRegie(ctx.tenantId)).find(p => p.id === d.panneauId)
  // On garde la distance au panneau, pas l'endroit où se trouvait le photographe.
  const metres = panneau ? Math.round(kmEntre(panneau.point, d.position!) * 1000) : null
  return deposer(ctx, { type: 'PHOTO', panneauId: d.panneauId, faceId: d.faceId, donnees: { genre: d.genre, le: d.le, dateLue: d.dateLue, metres } }, photo)
}
export async function proposerFace(ctx: RegieCtx, d: Proposition, photo: Uint8Array | null) {
  await campagneDe(ctx)
  if (!await lieuParPosition(d.point[1], d.point[0])) throw new AffichageError('Ce point est hors de la Tunisie.')
  if (await compter(ctx, { type: 'PROPOSITION', etat: 'RECU' }) >= PROPOSITIONS_EN_ATTENTE) throw new AffichageError(`${PROPOSITIONS_EN_ATTENTE} propositions attendent déjà la réponse de l’enseigne.`)
  return deposer(ctx, { type: 'PROPOSITION', donnees: d }, photo)
}
/** Tant que l'enseigne ne l'a pas traité, la régie peut reprendre ce qu'elle a envoyé. */
export async function reprendreDepot(ctx: RegieCtx, id: string) {
  const r = await platformDb.affichageDepot.deleteMany({ where: { id, tenantId: ctx.tenantId, campagneId: ctx.campagneId, regie: ctx.regie, etat: 'RECU', type: { in: ['PHOTO', 'PROPOSITION'] } } })
  if (!r.count) throw new AffichageError('L’enseigne a déjà traité cet envoi.')
  await effacerPhoto(ctx.tenantId, id); await journalRegie(ctx, 'REGIE_REPRISE')
}
export const photoDeRegie = async (ctx: RegieCtx, id: string): Promise<boolean> => await compter(ctx, { id, aPhoto: true }) === 1
