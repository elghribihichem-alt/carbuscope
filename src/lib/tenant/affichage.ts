import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { constatSchema, faceSchema, panneauSchema, type Constat, type Correction, type EspaceAffichage, type Orientation, type Panneau, type SaisieConstat, type SaisiePanneau } from '@/lib/affichage'
import { gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import { reconnaisseurLieux } from '@/lib/territoire/referentiel'
import type { SessionUser } from '@/lib/types'
import { catalogValues, CatalogConflictError, objectValues, supprimerCatalogValue, writeCatalogValues, type Values } from './catalog'
import { requireMatrix } from './matrix'
import { allows, dansPerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { stationsPourCarte, toutesLesStations } from './stations-carte'

/** Panneau repéré par une enseigne, et constats d'une enseigne sur un panneau (commun ou repéré) : mêmes règles d'étanchéité. */
export const PANNEAU = 'AD_PANEL', CONSTATS = 'AD_SIGHTING'
const HORS_HISTORIQUE = ['repere', 'constats', 'orientations'] as const
export class AffichageError extends Error {}
type Acteur = SessionUser & { tenantId: string }

export function acteurEnseigne(actor: SessionUser | null): asserts actor is Acteur {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour voir l’affichage urbain.')
}

// ---- Panneaux communs : la livraison de la régie, puis les corrections de la console par-dessus. ----
const mesure = z.number().positive().nullable().catch(null)
const livre = z.object({
  code: z.string(), owner: z.string(), address: z.string(), lat: z.number(), lng: z.number(), governorat: z.string(), delegation: z.string(),
  faces: z.array(z.object({ id: z.string(), code: z.string(), orientation: faceSchema.shape.orientation.catch(null), direction: z.string().nullable(), lighting: z.string().nullable(), widthM: mesure, heightM: mesure, passagesPerDay: z.number().nullable() })).min(1),
})
const correctionLue = z.object({ point: z.tuple([z.number(), z.number()]), faces: z.array(faceSchema), gouvernorat: z.string(), delegation: z.string() })
const ECLAIRAGE_LIVRE: Record<string, 'OUI' | 'SOLAIRE'> = { ECLAIRE: 'OUI', ELECTRIQUE: 'OUI', SOLAIRE: 'SOLAIRE' }

async function panneauxCommuns(): Promise<Panneau[]> {
  const [lignes, lieux] = await Promise.all([platformDb.mediaUrbanReference.findMany({ orderBy: { code: 'asc' } }), reconnaisseurLieux(null)])
  return lignes.map((l): Panneau => {
    const v = livre.parse(l.values), c = correctionLue.safeParse(objectValues(l.values).correction).data, point: Panneau['point'] = c?.point ?? [v.lng, v.lat]
    // Une position corrigée fait foi ; sinon le lieu livré, reconnu par le référentiel.
    const gouvernorat = c?.gouvernorat ?? lieux.reconnaitre(v.governorat, { niveau: 'GOUVERNORAT' }).code ?? '', delegation = c?.delegation ?? (gouvernorat ? lieux.reconnaitre(v.delegation, { niveau: 'DELEGATION', parentCode: gouvernorat }).code : null) ?? ''
    return { id: l.id, code: v.code, version: l.version, origine: 'COMMUN', regie: v.owner, repere: v.address, point, gouvernorat, delegation, constats: [], versionConstats: 0,
      faces: v.faces.map(f => { const x = c?.faces.find(y => y.id === f.id); return { id: f.id, code: f.code, parNous: false, orientation: x ? x.orientation : f.orientation, direction: x ? x.direction : f.direction ?? '', eclairage: x ? x.eclairage : ECLAIRAGE_LIVRE[f.lighting ?? ''] ?? null, basM: x?.basM ?? null, largeurM: f.widthM, hauteurM: f.heightM, passages: f.passagesPerDay } }) }
  })
}

// ---- Espace enseigne ----
const repereLu = panneauSchema.omit({ faces: true }).extend({ faces: z.array(faceSchema).min(1), code: z.string(), gouvernorat: z.string(), delegation: z.string(), auteur: z.string(), passages: z.number().nullish() })
const constatsLus = z.array(constatSchema.extend({ id: z.string(), auteur: z.string() })), orientationsLues = z.record(z.string(), faceSchema.shape.orientation.unwrap())
const plusRecent = (a: Constat, b: Constat) => b.le.localeCompare(a.le)

const lirePrives = (lignes: { entityId: string; version: number; values: unknown }[]) => lignes.flatMap((r): Panneau[] => {
  const v = repereLu.safeParse(r.values).data
  return v ? [{ id: r.entityId, code: v.code, version: r.version, origine: 'PRIVE', regie: v.regie, repere: v.repere, point: v.point, gouvernorat: v.gouvernorat, delegation: v.delegation, constats: [], versionConstats: 0, faces: v.faces.map(f => ({ ...f, parNous: false, code: v.faces.length > 1 ? `${v.code} ${f.id}` : v.code, largeurM: v.largeurM, hauteurM: v.hauteurM, passages: v.passages ?? null })) }] : []
})
/** Les panneaux d'une enseigne sans personne de connecté chez elle : pour la page d'une régie. Ni constat, ni orientation notée. */
export async function panneauxPourRegie(tenantId: string): Promise<Panneau[]> {
  const [communs, prives] = await Promise.all([panneauxCommuns(), platformDb.tenantCatalogValue.findMany({ where: { tenantId, entityType: PANNEAU } })])
  return [...lirePrives(prives), ...communs]
}
export async function panneauxVisibles(actor: Acteur): Promise<Panneau[]> {
  const [communs, reperes, vus] = await Promise.all([panneauxCommuns(), catalogValues(actor, PANNEAU), catalogValues(actor, CONSTATS)])
  const parPanneau = new Map(vus.map(r => [r.entityId, { version: r.version, liste: constatsLus.safeParse(objectValues(r.values).constats).data ?? [], orientations: orientationsLues.safeParse(objectValues(r.values).orientations).data ?? {} }]))
  return [...lirePrives(reperes), ...communs].filter(p => dansPerimetre(actor.matrix, p.gouvernorat, p.delegation)).map(p => {
    const c = parPanneau.get(p.id)
    // L'orientation du référentiel commun fait foi ; à défaut, celle que l'enseigne a notée pour elle.
    return { ...p, faces: p.faces.map(f => { const notee = c?.orientations[f.id]; return f.orientation || !notee ? f : { ...f, orientation: notee, parNous: true } }), constats: c ? [...c.liste].sort(plusRecent) : [], versionConstats: c?.version ?? 0 }
  })
}
export async function espaceAffichage(user: SessionUser | null): Promise<EspaceAffichage> {
  acteurEnseigne(user)
  await requireMatrix(user, 'media')
  const droit = (a: 'create' | 'update' | 'delete' | 'export') => allows(user.matrix, 'media', a), [panneaux, stations] = await Promise.all([panneauxVisibles(user), stationsPourCarte(user)])
  return { enseigne: user.brandName ?? 'Enseigne', marque: user.brandSlug ?? null, panneaux, stations, stationsDisponibles: allows(user.matrix, 'stations'), droits: { creer: droit('create'), modifier: droit('update'), supprimer: droit('delete'), exporter: droit('export') } }
}
// La position fait foi : le lieu administratif n'est jamais demandé ni pris sur parole.
async function situer(point: SaisiePanneau['point']) {
  const delegation = await lieuParPosition(point[1], point[0]), gouvernorat = gouvernoratDeDelegation(delegation)
  if (!delegation || !gouvernorat) throw new AffichageError('Ce point est hors de la Tunisie.')
  return { gouvernorat, delegation }
}
async function situerChezSoi(actor: Acteur, point: SaisiePanneau['point']) {
  const lieu = await situer(point)
  if (!dansPerimetre(actor.matrix, lieu.gouvernorat, lieu.delegation)) throw new TenantScopeError('Ce point est hors de votre périmètre.')
  return lieu
}
async function visible(actor: Acteur, id: string) {
  const p = (await panneauxVisibles(actor)).find(x => x.id === id)
  if (!p) throw new TenantScopeError('Panneau introuvable dans votre espace.')
  return p
}
/** `passages` : seulement quand la régie les déclare en proposant la face. */
export async function ajouterPanneau(actor: SessionUser | null, data: SaisiePanneau, constat: SaisieConstat | null, passages: number | null = null): Promise<string> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'create')
  if (constat && !data.faces.some(f => f.id === constat.faceId)) throw new AffichageError('Cette face n’existe pas.')
  const id = randomUUID()
  await writeCatalogValues(actor, PANNEAU, id, { ...data, code: `PR-${id.slice(0, 6).toUpperCase()}`, ...await situerChezSoi(actor, data.point), passages, auteur: actor.name } as Values, {}, 'PRIVATE', 0, HORS_HISTORIQUE)
  if (constat) await ecrireConstats(actor, { id, versionConstats: 0 }, [], { ...constat, id: randomUUID(), auteur: actor.name })
  return id
}
export async function modifierPanneau(actor: SessionUser | null, id: string, version: number, data: SaisiePanneau): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const p = await visible(actor, id)
  if (p.origine !== 'PRIVE') throw new AffichageError('Ce panneau est commun à toutes les enseignes : BLACK BARIL le corrige.')
  if (p.constats.some(c => !data.faces.some(f => f.id === c.faceId))) throw new AffichageError('Une face a déjà un constat : retirez-le avant de supprimer cette face.')
  await writeCatalogValues(actor, PANNEAU, id, { ...data, ...await situerChezSoi(actor, data.point) } as Values, {}, 'PRIVATE', version, HORS_HISTORIQUE)
}
export async function supprimerPanneau(actor: SessionUser | null, id: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'delete')
  const p = await visible(actor, id)
  if (p.origine !== 'PRIVE') throw new AffichageError('Ce panneau est commun à toutes les enseignes.')
  const prise = (await catalogValues(actor, 'AD_CAMPAIGN')).map(c => objectValues(c.values)).find(v => Array.isArray(v.faces) && v.faces.some(f => objectValues(f).panneauId === id))
  if (prise) throw new AffichageError(`Ce panneau est dans la campagne « ${prise.nom} » : retirez-le d’abord de la campagne.`)
  await supprimerCatalogValue(actor, PANNEAU, id, version, { code: p.code }, [CONSTATS])
}
/** Vers où regarde une face : dans la fiche d'un panneau repéré, ou, pour un panneau commun, chez l'enseigne seulement. */
export async function noterOrientation(actor: SessionUser | null, id: string, version: number, faceId: string, orientation: Orientation | null): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const p = await visible(actor, id), face = p.faces.find(f => f.id === faceId)
  if (!face) throw new AffichageError('Cette face n’existe pas.')
  if (p.origine === 'PRIVE') {
    const ligne = (await catalogValues(actor, PANNEAU)).find(r => r.entityId === id), faces = repereLu.parse(ligne?.values).faces.map(f => f.id === faceId ? { ...f, orientation } : f)
    await writeCatalogValues(actor, PANNEAU, id, { faces } as unknown as Values, {}, 'PRIVATE', version, HORS_HISTORIQUE)
    return
  }
  if (face.orientation && !face.parNous) throw new AffichageError('L’orientation de cette face est déjà relevée dans le référentiel commun.')
  const orientations = Object.fromEntries([...p.faces.flatMap(f => f.parNous && f.id !== faceId ? [[f.id, f.orientation]] : []), ...(orientation ? [[faceId, orientation]] : [])])
  await writeCatalogValues(actor, CONSTATS, id, { orientations } as Values, {}, 'PRIVATE', version, HORS_HISTORIQUE)
}
const ecrireConstats = (actor: Acteur, p: Pick<Panneau, 'id' | 'versionConstats'>, reste: Constat[], nouveau: Constat | null) =>
  writeCatalogValues(actor, CONSTATS, p.id, { constats: nouveau ? [...reste, nouveau] : reste, dernier: nouveau ? { vu: nouveau.vu, le: nouveau.le } : null } as unknown as Values, {}, 'PRIVATE', p.versionConstats, HORS_HISTORIQUE)
export async function noterConstat(actor: SessionUser | null, id: string, version: number, data: SaisieConstat): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const p = await visible(actor, id)
  if (p.versionConstats !== version) throw new CatalogConflictError()
  if (!p.faces.some(f => f.id === data.faceId)) throw new AffichageError('Cette face n’existe pas.')
  await ecrireConstats(actor, p, p.constats, { ...data, id: randomUUID(), auteur: actor.name })
}
export async function retirerConstat(actor: SessionUser | null, id: string, version: number, constatId: string): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const p = await visible(actor, id)
  if (p.versionConstats !== version || !p.constats.some(c => c.id === constatId)) throw new CatalogConflictError()
  await ecrireConstats(actor, p, p.constats.filter(c => c.id !== constatId), null)
}

// ---- Console : les panneaux communs seulement. Ni panneau repéré, ni constat d'une enseigne. ----
export async function socleAffichage(actor: SessionUser, ecrire: boolean): Promise<EspaceAffichage> {
  const [panneaux, stations] = await Promise.all([panneauxCommuns(), toutesLesStations(actor)])
  return { enseigne: 'BLACK BARIL', marque: null, panneaux, stations, stationsDisponibles: true, droits: { creer: false, modifier: ecrire, supprimer: false, exporter: true } }
}
export async function corrigerPanneau(actor: SessionUser, d: Correction): Promise<void> {
  const ligne = await platformDb.mediaUrbanReference.findUnique({ where: { id: d.id } }), v = livre.safeParse(ligne?.values).data
  if (!ligne || !v) throw new AffichageError('Panneau introuvable.')
  if (d.faces.length !== v.faces.length || d.faces.some(f => !v.faces.some(x => x.id === f.id))) throw new AffichageError('Les faces ne correspondent pas à ce panneau.')
  const correction = { point: d.point, ...await situer(d.point), faces: d.faces, par: actor.name, le: new Date().toISOString() }
  const ecrit = await platformDb.mediaUrbanReference.updateMany({ where: { id: d.id, version: d.version }, data: { values: { ...objectValues(ligne.values), correction } as unknown as Prisma.InputJsonObject, version: { increment: 1 } } })
  if (!ecrit.count) throw new CatalogConflictError()
  await platformDb.auditEvent.create({ data: { kind: 'SYSTEME', actor: actor.email, message: `Affichage urbain · panneau ${v.code} corrigé` } })
}
