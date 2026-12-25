import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { lireReleves, lireServices, REGISTRES, type Droits, type EspacePoints, type EspaceSocle, type FichePoint, type Operation, type PointTerrain, type Registre, type Releve, type SaisieReleve } from '@/lib/registre-terrain'
import { dansTerritoire, gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import type { SessionUser } from '@/lib/types'
import { CatalogConflictError } from './catalog'
import { requireMatrix } from './matrix'
import { allows, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { stationsPourCarte, toutesLesStations } from './stations-carte'

/** Droit du module et nom dans l'historique, pour chaque registre. */
const ACCES = { INFORMEL: { module: 'shadow', trace: 'INFORMAL_POINT' }, GARAGE: { module: 'hubs', trace: 'GARAGE_POINT' } } as const
export class PointInputError extends Error {}
type Acteur = SessionUser & { tenantId: string }
/** Qui écrit : une enseigne, chez elle seulement, ou la console, dans le socle seulement (`tenantId: null`). */
type Auteur = { registre: Registre; actor: SessionUser; tenantId: string | null }
type Ligne = Prisma.PointTerrainGetPayload<object>
type Tx = Prisma.TransactionClient

const lire = (l: Ligne): PointTerrain | null => {
  const releves = lireReleves(l.releves)
  return releves.length ? { id: l.id, code: l.code, version: l.version, type: l.type as FichePoint['type'], repere: l.repere, acces: l.acces, services: lireServices(l.services), reseau: l.reseau, point: [l.lng, l.lat], gouvernorat: l.governorateCode, delegation: l.delegationCode, releves,
    origine: l.tenantId === null ? 'COMMUN' : l.communId ? 'COMPLETE' : 'PRIVE', proposition: l.proposition as PointTerrain['proposition'] } : null
}
const lireTout = (lignes: Ligne[]) => lignes.flatMap(l => lire(l) ?? [])
const dansPerimetre = (actor: SessionUser, p: { gouvernorat: string; delegation: string }) => {
  const territoire = actor.matrix ? territoirePerimetre(actor.matrix.stationScope) : null
  return !territoire || dansTerritoire(territoire, p.gouvernorat, p.delegation)
}
async function enseigne(registre: Registre, actor: SessionUser | null, action: 'read' | 'create' | 'update' | 'delete'): Promise<Auteur & { actor: Acteur; tenantId: string }> {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError(`Ouvrez un espace enseigne pour utiliser ${REGISTRES[registre].module}.`)
  await requireMatrix(actor, ACCES[registre].module, action)
  return { registre, actor: actor as Acteur, tenantId: actor.tenantId }
}

/** Les lieux qu'une enseigne voit : le socle, et les siens. Un lieu commun qu'elle a repris ne compte pas deux fois : sa version remplace l'autre. */
async function pointsVisibles(registre: Registre, tenantId: string): Promise<PointTerrain[]> {
  const lignes = await platformDb.pointTerrain.findMany({ where: { registre, OR: [{ tenantId: null }, { tenantId }] }, orderBy: { creeLe: 'desc' } })
  const repris = new Set(lignes.flatMap(l => l.tenantId ? l.communId ?? [] : []))
  return lireTout(lignes.filter(l => !repris.has(l.id)))
}
/** Les mêmes, dans le périmètre de la personne. */
export const pointsAccessibles = async (registre: Registre, actor: SessionUser, tenantId: string) => (await pointsVisibles(registre, tenantId)).filter(p => dansPerimetre(actor, p))
export async function espacePoints(registre: Registre, user: SessionUser | null): Promise<EspacePoints> {
  const { actor, tenantId } = await enseigne(registre, user, 'read'), droit = (a: 'create' | 'update' | 'delete' | 'export') => allows(actor.matrix, ACCES[registre].module, a)
  return {
    registre, enseigne: actor.brandName ?? 'Enseigne', auteur: actor.name, points: await pointsAccessibles(registre, actor, tenantId),
    stations: await stationsPourCarte(actor), stationsDisponibles: allows(actor.matrix, 'stations'),
    droits: { creer: droit('create'), modifier: droit('update'), supprimer: droit('delete'), exporter: droit('export') },
  }
}
export async function espaceSocle(registre: Registre, actor: SessionUser, ecrire: boolean): Promise<EspaceSocle> {
  const [communs, proposes, stations] = await Promise.all([
    platformDb.pointTerrain.findMany({ where: { registre, tenantId: null }, orderBy: { creeLe: 'desc' } }),
    // La console ne lit aucun point privé, sauf ceux que l'enseigne lui propose elle-même.
    platformDb.pointTerrain.findMany({ where: { registre, tenantId: { not: null }, proposition: 'PROPOSE' }, include: { tenant: { select: { name: true } } }, orderBy: { modifieLe: 'asc' } }),
    toutesLesStations(actor),
  ])
  const droits: Droits = { creer: ecrire, modifier: ecrire, supprimer: ecrire, exporter: true }
  return { registre, enseigne: 'BLACK BARIL', auteur: actor.name, points: lireTout(communs), stations, stationsDisponibles: true, droits,
    propositions: proposes.flatMap(l => { const p = lire(l); return p ? [{ ...p, releves: p.releves.map(anonyme), enseigne: l.tenant?.name ?? 'Enseigne' }] : [] }) }
}

// La position fait foi : le lieu administratif n'est jamais demandé ni pris sur parole.
async function situer({ actor }: Auteur, point: FichePoint['point']) {
  const delegationCode = await lieuParPosition(point[1], point[0]), governorateCode = gouvernoratDeDelegation(delegationCode)
  if (!delegationCode || !governorateCode) throw new PointInputError(`Le point ${point[1]}, ${point[0]} est hors de la Tunisie.`)
  if (!dansPerimetre(actor, { gouvernorat: governorateCode, delegation: delegationCode })) throw new TenantScopeError('Ce point est hors de votre périmètre.')
  return { governorateCode, delegationCode, lat: point[1], lng: point[0] }
}
const signer = (auteur: Auteur, r: SaisieReleve): Releve => ({ ...r, id: randomUUID(), saisiPar: auteur.tenantId ? auteur.actor.name : 'BLACK BARIL', saisiLe: new Date().toISOString() })
/** Ce qu'une enseigne livre au socle : l'état et sa date. Ni son auteur, ni sa note, ni ses prix. */
const anonyme = (r: Releve): Releve => ({ ...r, saisiPar: 'Une enseigne', source: '', note: '', produits: [] })
const nouveauCode = (registre: Registre) => `${REGISTRES[registre].prefixe}-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`
const json = (v: unknown) => v as Prisma.InputJsonValue

/** La trace garde le code, l'action et l'état. Repère, accès et note restent hors de l'historique, qui ne s'efface pas. */
async function tracer(tx: Tx, { registre, actor, tenantId }: Auteur, code: string, action: string, apres: Record<string, unknown> = {}) {
  if (tenantId) await tx.tenantDataAudit.create({ data: { tenantId, actorId: actor.id, actorName: actor.name, entityType: ACCES[registre].trace, entityId: code, action, before: {}, after: json(apres) } })
  else await tx.auditEvent.create({ data: { kind: 'SYSTEME', actor: actor.email, message: `${REGISTRES[registre].module} · socle · ${code} · ${ACTIONS[action] ?? action}${apres.etat ? ` · ${String(apres.etat)}` : ''}` } })
}
const ACTIONS: Record<string, string> = { CREATE: 'point ajouté', FICHE: 'fiche modifiée', RELEVE: 'relevé ajouté', RETIRER_RELEVE: 'relevé retiré', DELETE: 'point supprimé', ACCEPTER: 'proposition acceptée', REFUSER: 'proposition non retenue' }

const HUB_PRIVE = 'Un hub appartient à son enseigne : il n’entre pas dans le socle commun.'
const refuseAuSocle = (auteur: Auteur, type: string) => type === 'HUB' && !auteur.tenantId
async function ajouter(auteur: Auteur, points: (FichePoint & { releve: SaisieReleve })[]): Promise<string[]> {
  if (points.some(p => refuseAuSocle(auteur, p.type))) throw new PointInputError(HUB_PRIVE)
  const lignes: Prisma.PointTerrainCreateManyInput[] = []
  for (const { point, releve, ...fiche } of points) lignes.push({ id: randomUUID(), code: nouveauCode(auteur.registre), registre: auteur.registre, tenantId: auteur.tenantId, ...fiche, ...await situer(auteur, point), releves: json([signer(auteur, releve)]), creePar: auteur.actor.name, modifieLe: new Date() })
  await platformDb.$transaction(async (tx: Tx) => {
    await tx.pointTerrain.createMany({ data: lignes })
    for (const [i, l] of lignes.entries()) await tracer(tx, auteur, l.code, 'CREATE', { type: l.type, etat: points[i].releve.etat, le: points[i].releve.le, position: points[i].point })
  }, { timeout: 30_000 })
  return lignes.map(l => l.id!)
}

async function modifier(auteur: Auteur, id: string, version: number, op: Operation): Promise<string> {
  const ligne = await platformDb.pointTerrain.findFirst({ where: { id, registre: auteur.registre, OR: [{ tenantId: auteur.tenantId }, { tenantId: null }] } }), p = ligne && lire(ligne)
  if (!ligne || !p || !dansPerimetre(auteur.actor, p)) throw new TenantScopeError('Point introuvable dans votre espace.')
  // Une enseigne ne modifie jamais le socle : son relevé crée sa propre version du point, qui remplace l'autre dans son espace.
  if (auteur.tenantId && ligne.tenantId === null) {
    if (op.action !== 'RELEVE') throw new TenantScopeError('Ce point appartient au socle commun. Ajoutez votre propre relevé pour le compléter.')
    if (ligne.version !== version) throw new CatalogConflictError()
    const copie = { id: randomUUID(), code: nouveauCode(auteur.registre), registre: auteur.registre, tenantId: auteur.tenantId, communId: ligne.id, type: ligne.type, repere: ligne.repere, acces: ligne.acces, services: json(p.services), reseau: ligne.reseau, ...(await situer(auteur, op.data.point ?? p.point)), releves: json([...p.releves, signer(auteur, op.data.releve)]), creePar: auteur.actor.name }
    await platformDb.$transaction(async (tx: Tx) => { await tx.pointTerrain.create({ data: copie }); await tracer(tx, auteur, copie.code, 'CREATE', { pointCommun: ligne.code, etat: op.data.releve.etat, le: op.data.releve.le }) })
    return copie.id
  }
  let data: Prisma.PointTerrainUpdateManyMutationInput & Partial<Awaited<ReturnType<typeof situer>>>, apres: Record<string, unknown> = {}
  switch (op.action) {
    case 'FICHE': { const { point, ...fiche } = op.data; if (refuseAuSocle(auteur, fiche.type)) throw new PointInputError(HUB_PRIVE); data = { ...fiche, ...await situer(auteur, point) }; apres = { type: fiche.type, position: point }; break }
    case 'RELEVE': data = { releves: json([...p.releves, signer(auteur, op.data.releve)]), ...(op.data.point ? await situer(auteur, op.data.point) : {}) }; apres = { etat: op.data.releve.etat, le: op.data.releve.le, ...(op.data.point ? { position: op.data.point } : {}) }; break
    case 'RETIRER_RELEVE': {
      const retire = p.releves.find(r => r.id === op.data.id)
      if (!retire) throw new PointInputError('Ce relevé n’existe plus.')
      if (p.releves.length === 1) throw new PointInputError('C’est le seul relevé de ce point. Supprimez plutôt le point.')
      data = { releves: json(p.releves.filter(r => r !== retire)) }; apres = { etat: retire.etat, le: retire.le }; break
    }
    case 'PROPOSER':
      if (!auteur.tenantId || p.origine !== 'PRIVE') throw new PointInputError('Seul un point propre à votre enseigne peut être proposé au socle commun.')
      if (p.type === 'HUB') throw new PointInputError(HUB_PRIVE)
      data = { proposition: 'PROPOSE' }; break
  }
  await platformDb.$transaction(async (tx: Tx) => {
    const change = await tx.pointTerrain.updateMany({ where: { id, version, tenantId: auteur.tenantId }, data: { ...data, version: { increment: 1 } } })
    if (!change.count) throw new CatalogConflictError()
    await tracer(tx, auteur, ligne.code, op.action, apres)
  })
  return id
}

async function supprimer(auteur: Auteur, id: string, version: number) {
  const ligne = await platformDb.pointTerrain.findFirst({ where: { id, registre: auteur.registre, tenantId: auteur.tenantId } }), p = ligne && lire(ligne)
  if (!ligne || (p && !dansPerimetre(auteur.actor, p))) throw new TenantScopeError('Point introuvable dans votre espace.')
  await platformDb.$transaction(async (tx: Tx) => {
    const retire = await tx.pointTerrain.deleteMany({ where: { id, version, tenantId: auteur.tenantId } })
    if (!retire.count) throw new CatalogConflictError()
    await tracer(tx, auteur, ligne.code, 'DELETE', { type: ligne.type })
  })
}

export const ajouterPoints = async (registre: Registre, user: SessionUser | null, points: Parameters<typeof ajouter>[1]) => ajouter(await enseigne(registre, user, 'create'), points)
export const modifierPoint = async (registre: Registre, user: SessionUser | null, id: string, version: number, op: Operation) => modifier(await enseigne(registre, user, 'update'), id, version, op)
export const supprimerPoint = async (registre: Registre, user: SessionUser | null, id: string, version: number) => supprimer(await enseigne(registre, user, 'delete'), id, version)
export const ajouterAuSocle = (registre: Registre, actor: SessionUser, points: Parameters<typeof ajouter>[1]) => ajouter({ registre, actor, tenantId: null }, points)
export const modifierSocle = (registre: Registre, actor: SessionUser, id: string, version: number, op: Operation) => modifier({ registre, actor, tenantId: null }, id, version, op)
export const supprimerDuSocle = (registre: Registre, actor: SessionUser, id: string, version: number) => supprimer({ registre, actor, tenantId: null }, id, version)

/** Réponse de la console à une proposition. Acceptée, elle crée le point commun ; l'enseigne garde sa version complète. */
export async function trancherProposition(registre: Registre, actor: SessionUser, id: string, version: number, accepter: boolean) {
  const auteur: Auteur = { registre, actor, tenantId: null }
  await platformDb.$transaction(async (tx: Tx) => {
    const ligne = await tx.pointTerrain.findFirst({ where: { id, registre, version, proposition: 'PROPOSE', tenantId: { not: null } } }), p = ligne && lire(ligne)
    if (!ligne || !p) throw new CatalogConflictError()
    let communId: string | null = null
    if (accepter) {
      communId = randomUUID()
      const code = nouveauCode(registre)
      await tx.pointTerrain.create({ data: { id: communId, code, registre, type: ligne.type, repere: ligne.repere, acces: ligne.acces, services: json(p.services), reseau: ligne.reseau, lat: ligne.lat, lng: ligne.lng, governorateCode: ligne.governorateCode, delegationCode: ligne.delegationCode, releves: json(p.releves.map(anonyme)), creePar: 'Une enseigne' } })
      await tracer(tx, auteur, code, 'ACCEPTER')
    } else await tracer(tx, auteur, ligne.code, 'REFUSER')
    const change = await tx.pointTerrain.updateMany({ where: { id, version }, data: { communId, proposition: accepter ? null : 'REFUSE', version: { increment: 1 } } })
    if (!change.count) throw new CatalogConflictError()
    await tx.tenantDataAudit.create({ data: { tenantId: ligne.tenantId!, actorId: actor.id, actorName: 'BLACK BARIL', entityType: ACCES[registre].trace, entityId: ligne.code, action: accepter ? 'ACCEPTER' : 'REFUSER', before: {}, after: {} } })
  })
}
