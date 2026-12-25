import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { ABSENTE, changements, ETAT_JOURNAL, nouveauSchema, sansDoublons, SOURCES, surStation, trier, type EspaceMouvements, type Evenement, type Mouvement, type Nouveau, type Proposee, type Proposition, type Source, type TypeMouvement } from '@/lib/mouvements'
import { SharedStationError } from '@/lib/shared-station-edit'
import { canManageStation } from '@/lib/station-permissions'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import type { StationCarte } from '@/lib/stations-carte'
import { NOM_GOUVERNORAT_DEFAUT } from '@/lib/territoire/gouvernorats'
import { dansTerritoire, gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import { nomLieu } from '@/lib/territoire/referentiel'
import type { SessionUser } from '@/lib/types'
import { catalogValues, CatalogConflictError, objectValues, resetCatalogValues, writeCatalogValues, type Values } from './catalog'
import { requireMatrix } from './matrix'
import { allows, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { invalidateSocle } from './socle-cache'
import { enregistrerEvenement, EvenementError } from './station-events'
import { stationsPourCarte } from './stations-carte'

/** Station pas encore recensée, notée par une enseigne ; ou proposition d'un mouvement de son journal (même identifiant que l'événement). */
export const MOUVEMENT = 'MARKET_MOVE'
/** La trace garde le fait et sa date, jamais la note : l'historique ne s'efface pas. */
const HORS_HISTORIQUE = ['note'] as const
export class MouvementError extends Error {}
type Acteur = SessionUser & { tenantId: string }
type Stocke = { genre: 'NOUVEAU' | 'STATION'; type: TypeMouvement; proposition: Proposition | null; gouvernorat: string; delegation: string | null; auteur: string; stationId?: string }

function acteurEnseigne(actor: SessionUser | null): asserts actor is Acteur {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour voir les mouvements du marché.')
}
const dansPerimetre = (actor: Acteur, gouvernorat: string, delegation: string | null) => {
  const territoire = actor.matrix ? territoirePerimetre(actor.matrix.stationScope) : null
  return !territoire || dansTerritoire(territoire, gouvernorat, delegation)
}
const nomEnseigne = (slug: string | null) => slug && Object.hasOwn(NETWORK_BRANDS, slug) ? NETWORK_BRANDS[slug as keyof typeof NETWORK_BRANDS] : 'Enseigne inconnue'
const lireSource = (s: unknown): Source => typeof s === 'string' && Object.hasOwn(SOURCES, s) ? s as Source : 'AUTRE'
/** Station notée par l'enseigne, relue avec tolérance : une date passée reste lisible. */
function lireNouveau(values: unknown): (Nouveau & Stocke) | null {
  const v = objectValues(values) as unknown as Nouveau & Stocke, lu = nouveauSchema.safeParse({ type: v.type, enseigne: v.enseigne ?? null, repere: v.repere, note: v.note ?? '', le: v.le, source: v.source, point: v.point })
  return v.genre === 'NOUVEAU' && lu.success ? { ...lu.data, genre: v.genre, proposition: v.proposition ?? null, gouvernorat: v.gouvernorat, delegation: v.delegation ?? null, auteur: v.auteur ?? '' } : null
}

export async function lireMouvements(actor: SessionUser | null): Promise<{ mouvements: Mouvement[]; stations: StationCarte[] }> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch')
  const stations = await stationsPourCarte(actor), parId = new Map(stations.map(s => [s.id, s]))
  const [lignes, fiches, marques] = await Promise.all([
    stations.length ? platformDb.stationEvent.findMany({ where: { stationId: { in: [...parId.keys()] }, OR: [{ tenantId: null }, { tenantId: actor.tenantId }] } }) : [],
    catalogValues(actor, MOUVEMENT), platformDb.brand.findMany({ select: { id: true, slug: true } }),
  ])
  const slug = new Map(marques.map(m => [m.id, m.slug])), marque = (id: string | null) => id ? slug.get(id) ?? null : null
  const evenements: Evenement[] = lignes.map(l => ({ id: l.id, stationId: l.stationId, commun: l.tenantId === null, avant: l.previousStatus, apres: l.status, enseigneAvant: marque(l.previousBrandId), enseigneApres: marque(l.newBrandId),
    le: l.occurredOn.toISOString().slice(0, 10), source: l.source, note: l.note, auteur: l.actorName, creeLe: l.createdAt.toISOString() }))
  const suivi = new Map(fiches.map(f => [f.entityId, { version: f.version, ...objectValues(f.values) as unknown as Stocke }]))
  const duJournal = changements(evenements).map(({ type, evenement: e }): Mouvement => {
    const station = parId.get(e.stationId)!, enseigne = type === 'REPRISE' ? e.enseigneApres : station.brandSlug, p = e.commun ? undefined : suivi.get(e.id)
    return { id: e.id, version: p?.version ?? 0, type, station, nom: station.name, enseigne, enseigneNom: type === 'REPRISE' ? nomEnseigne(enseigne) : station.brandName, enseigneAvant: type === 'REPRISE' ? nomEnseigne(e.enseigneAvant) : null, avant: e.avant,
      point: station.point, gouvernorat: station.gouvernorat, delegation: station.delegation, le: e.le, source: lireSource(e.source), note: e.note, auteur: e.commun ? 'BLACK BARIL' : e.auteur, origine: e.commun ? 'COMMUN' : 'PRIVE', proposition: p?.proposition ?? null }
  })
  const notees = fiches.flatMap((f): Mouvement[] => {
    const v = lireNouveau(f.values)
    return v && dansPerimetre(actor, v.gouvernorat, v.delegation) ? [{ id: f.entityId, version: f.version, type: v.type, station: null, nom: v.repere, enseigne: v.enseigne, enseigneNom: nomEnseigne(v.enseigne), enseigneAvant: null, avant: null,
      point: v.point, gouvernorat: v.gouvernorat, delegation: v.delegation, le: v.le, source: v.source, note: v.note, auteur: v.auteur, origine: 'PRIVE', proposition: v.proposition }] : []
  })
  return { mouvements: trier(sansDoublons([...duJournal, ...notees])), stations }
}
export async function espaceMouvements(actor: SessionUser | null): Promise<EspaceMouvements> {
  const lu = await lireMouvements(actor), droit = (a: 'create' | 'update' | 'delete' | 'export') => allows(actor!.matrix, 'watch', a)
  return { enseigne: actor!.brandName ?? 'Enseigne', ...lu, empechement: allows(actor!.matrix, 'stations') ? null : 'STATIONS',
    // Noter une fermeture change l'état de la station dans l'espace de l'enseigne : c'est le droit « Modifier » de Mes stations.
    droits: { noterStation: droit('create') && canManageStation(actor, null) && canManageStation(actor, null, 'create'), noterNouvelle: droit('create'), modifier: droit('update'), supprimer: droit('delete'), exporter: droit('export') } }
}

// La position fait foi : le lieu administratif n'est jamais demandé ni pris sur parole.
async function situer(actor: Acteur, point: Nouveau['point']) {
  const delegation = await lieuParPosition(point[1], point[0]), gouvernorat = gouvernoratDeDelegation(delegation)
  if (!delegation || !gouvernorat) throw new MouvementError('Ce point est hors de la Tunisie.')
  if (!dansPerimetre(actor, gouvernorat, delegation)) throw new TenantScopeError('Ce point est hors de votre périmètre.')
  return { gouvernorat, delegation }
}
export async function noterNouvelle(actor: SessionUser | null, data: Nouveau): Promise<string> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch', 'create')
  const id = randomUUID()
  await writeCatalogValues(actor, MOUVEMENT, id, { genre: 'NOUVEAU', ...data, ...await situer(actor, data.point), auteur: actor.name, proposition: null } as Values, {}, 'PRIVATE', 0, HORS_HISTORIQUE)
  return id
}
async function ficheNotee(actor: Acteur, id: string) {
  const ligne = (await catalogValues(actor, MOUVEMENT)).find(f => f.entityId === id), v = ligne && lireNouveau(ligne.values)
  if (!ligne || !v || !dansPerimetre(actor, v.gouvernorat, v.delegation)) throw new TenantScopeError('Mouvement introuvable dans votre espace.')
  return { v, values: objectValues(ligne.values) }
}
export async function modifierNouvelle(actor: SessionUser | null, id: string, version: number, data: Nouveau): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch', 'update')
  const { v, values } = await ficheNotee(actor, id)
  if (v.proposition === 'RETENU') throw new MouvementError('Cette station est entrée dans le référentiel : elle se suit maintenant dans Mes stations.')
  // Une proposition porte sur ce que BLACK BARIL a lu : modifiée, la fiche se propose de nouveau.
  const patch = { ...data, ...await situer(actor, data.point), proposition: null } as Values
  await writeCatalogValues(actor, MOUVEMENT, id, patch, Object.fromEntries(Object.keys(patch).map(k => [k, values[k] ?? null])), 'PRIVATE', version, HORS_HISTORIQUE)
}
export async function supprimerNouvelle(actor: SessionUser | null, id: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch', 'delete')
  const { v } = await ficheNotee(actor, id)
  await platformDb.$transaction(async tx => {
    const retire = await tx.tenantCatalogValue.deleteMany({ where: { tenantId: actor.tenantId, entityType: MOUVEMENT, entityId: id, version } })
    if (!retire.count) throw new CatalogConflictError()
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: MOUVEMENT, entityId: id, action: 'DELETE', before: { type: v.type, enseigne: v.enseigne, le: v.le }, after: {} } })
  })
}
export async function proposerMouvement(actor: SessionUser | null, id: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch', 'update')
  const m = (await lireMouvements(actor)).mouvements.find(x => x.id === id && x.origine === 'PRIVE')
  if (!m) throw new TenantScopeError('Mouvement introuvable dans votre espace.')
  if (m.proposition === 'PROPOSE' || m.proposition === 'RETENU') throw new MouvementError('Ce mouvement est déjà proposé.')
  const copie = m.station ? { genre: 'STATION', type: m.type, stationId: m.station.id, enseigne: m.enseigne, le: m.le, source: m.source, gouvernorat: m.gouvernorat, delegation: m.delegation } : {}
  await writeCatalogValues(actor, MOUVEMENT, id, { ...copie, proposition: 'PROPOSE' } as Values, { proposition: m.proposition }, 'PRIVATE', version)
}
/**
 * Erreur de saisie. Le journal ne s'efface pas : l'état d'avant, à la même date, sort le mouvement de la liste. Quand cet état est celui
 * du référentiel, la station le suit de nouveau : sinon l'état propre à l'enseigne masquerait ce que BLACK BARIL établira plus tard.
 */
export async function annulerMouvement(actor: SessionUser | null, id: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'watch', 'update')
  await requireMatrix(actor, 'stations', 'update')
  const { mouvements } = await lireMouvements(actor), m = mouvements.find(x => x.id === id && x.origine === 'PRIVE'), station = m?.station
  if (!m || !station) throw new TenantScopeError('Mouvement introuvable dans votre espace.')
  if (m.version !== version) throw new CatalogConflictError()
  if (mouvements.some(x => x.origine === 'PRIVE' && x.station?.id === station.id && x.le > m.le)) throw new MouvementError('Un mouvement plus récent existe pour cette station : annulez-le d’abord.')
  // Une proposition encore sans réponse est retirée : BLACK BARIL ne doit pas retenir une erreur.
  if (m.proposition === 'PROPOSE') {
    const retiree = await platformDb.tenantCatalogValue.deleteMany({ where: { tenantId: actor.tenantId, entityType: MOUVEMENT, entityId: id, version } })
    if (!retiree.count) throw new CatalogConflictError()
  }
  await enregistrerEvenement(actor, station.id, { status: m.avant === 'CLOSED' || m.avant === 'RENOVATION' ? m.avant : 'ACTIVE', occurredOn: m.le, source: 'AUTRE', note: 'Erreur de saisie corrigée' })
  const [commun, propre] = await Promise.all([platformDb.station.findUnique({ where: { id: station.id }, select: { status: true } }), platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: 'STATION', entityId: station.id } } })])
  if (commun?.status !== m.avant) return
  const etat = ['status', 'lastVerified', 'verifiedBy'], autres = Object.keys(objectValues(propre?.values)).some(k => !etat.includes(k))
  await resetCatalogValues(actor, 'STATION', station.id, autres ? ['status'] : etat)
}

// ---- Console : seulement ce qu'une enseigne propose elle-même. ----
const enAttente = { entityType: MOUVEMENT, values: { path: ['proposition'], equals: 'PROPOSE' } } satisfies Prisma.TenantCatalogValueWhereInput
export async function propositionsRecues(): Promise<Proposee[]> {
  const lignes = await platformDb.tenantCatalogValue.findMany({ where: enAttente, include: { tenant: { select: { name: true } } }, orderBy: { updatedAt: 'asc' } })
  const vues = lignes.map(l => ({ l, v: objectValues(l.values) as unknown as Nouveau & Stocke }))
  const stations = new Map((await platformDb.station.findMany({ where: { id: { in: vues.flatMap(({ v }) => v.stationId ?? []) } }, select: { id: true, name: true, code: true, status: true, lat: true, lng: true } })).map(s => [s.id, s]))
  return vues.flatMap(({ l, v }) => {
    const s = v.stationId ? stations.get(v.stationId) : null
    if (v.genre === 'STATION' && !s) return []
    return [{ id: l.entityId, version: l.version, enseigneId: l.tenantId, proposePar: l.tenant.name, type: v.type, nom: s?.name ?? v.repere, enseigne: v.enseigne ?? null, enseigneNom: nomEnseigne(v.enseigne ?? null), point: s ? [s.lng, s.lat] : v.point,
      gouvernorat: v.gouvernorat, delegation: v.delegation ?? null, le: v.le, source: lireSource(v.source), stationCode: s?.code ?? null, etatActuel: s?.status ?? null }]
  })
}
/** Retenu, le mouvement passe dans le référentiel commun : le journal de la station, ou une station de plus. */
export async function trancherMouvement(actor: SessionUser, d: { enseigneId: string; id: string; version: number; accepter: boolean; nom?: string; enseigne?: string }): Promise<void> {
  const cle = { tenantId: d.enseigneId, entityType: MOUVEMENT, entityId: d.id }, ligne = await platformDb.tenantCatalogValue.findFirst({ where: { ...enAttente, ...cle, version: d.version } })
  if (!ligne) throw new CatalogConflictError()
  const v = objectValues(ligne.values) as unknown as Nouveau & Stocke
  // Réservée d'abord : deux réponses au même instant n'écrivent pas deux fois dans le référentiel.
  const passer = async (de: Proposition, a: Proposition, version: number) => (await platformDb.tenantCatalogValue.updateMany({ where: { ...cle, version }, data: { values: { ...objectValues(ligne.values), proposition: a } as Prisma.InputJsonObject, version: { increment: 1 } } })).count === 1
  if (d.accepter && v.genre === 'NOUVEAU' && (!d.nom || !(d.enseigne ?? v.enseigne))) throw new MouvementError('Donnez un nom et une enseigne à la nouvelle station.')
  if (!(await passer('PROPOSE', d.accepter ? 'RETENU' : 'REFUSE', d.version))) throw new CatalogConflictError()
  if (d.accepter) try {
    if (v.genre === 'STATION') {
      if (!v.stationId || !surStation(v.type)) throw new MouvementError('Proposition incomplète.')
      await enregistrerEvenement(actor, v.stationId, { status: ETAT_JOURNAL[v.type], occurredOn: v.le, source: v.source, note: '', ...(v.type === 'REPRISE' && v.enseigne ? { newBrandSlug: v.enseigne } : {}) })
    } else await ajouterStation(actor, v, d.nom!, d.enseigne ?? v.enseigne!)
  } catch (e) {
    await passer('RETENU', 'PROPOSE', d.version + 1)
    if (e instanceof EvenementError || e instanceof SharedStationError) throw new MouvementError(e.message)
    throw e
  }
  await platformDb.tenantDataAudit.create({ data: { tenantId: d.enseigneId, actorId: actor.id, actorName: 'BLACK BARIL', entityType: MOUVEMENT, entityId: d.id, action: d.accepter ? 'ACCEPTER' : 'REFUSER', before: {}, after: {} } })
  await platformDb.auditEvent.create({ data: { kind: 'SYSTEME', actor: actor.email, message: `Mouvements du marché · proposition ${d.accepter ? 'retenue' : 'non retenue'} · ${v.type}` } })
}
async function ajouterStation(actor: SessionUser, v: Nouveau & Stocke, nom: string, enseigne: string) {
  const marque = await platformDb.brand.findFirst({ where: { slug: enseigne }, select: { id: true } })
  if (!marque) throw new MouvementError('Enseigne inconnue.')
  const [lng, lat] = v.point, statut = v.type === 'CHANTIER' ? 'PROJECT' : 'ACTIVE', le = new Date(`${v.le}T00:00:00Z`)
  await platformDb.$transaction(async tx => {
    const s = await tx.station.create({ data: { code: 'BB-' + randomUUID().slice(0, 12), name: nom, brandId: marque.id, address: v.repere, gouvernorat: NOM_GOUVERNORAT_DEFAUT.get(v.gouvernorat) ?? v.gouvernorat, delegation: await nomLieu(null, v.delegation) ?? '',
      governorateCode: v.gouvernorat, delegationCode: v.delegation, lat, lng, status: statut, lastVerified: le, verifiedBy: actor.name } })
    await tx.stationEvent.create({ data: { stationId: s.id, tenantId: null, previousStatus: ABSENTE, status: statut, occurredOn: le, source: v.source, actorId: actor.id, actorName: actor.name } })
  })
  invalidateSocle()
}
