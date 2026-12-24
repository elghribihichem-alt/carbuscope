import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { locateAdministrativeArea } from '@/lib/administrative-reference'
import { allows } from '@/lib/tenant/matrix-policy'
import { shadowPublicationStates, visibleNationalSite } from './publication-registry'
import { mergeCatalogValues, objectValues } from '@/lib/tenant/catalog'
import type { SessionUser } from '@/lib/types'
import { nommeurShadow } from './lieux'
import { nextObservationStatus, observationInput, type SiteInput, type ObservationValues, type ObservationAction, type ShadowSite, type ShadowObservation, type ShadowEvent } from './contracts'

export class ShadowError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export type ShadowActor = { user: SessionUser; tenantId: string; tenantName: string }
type Transaction = Prisma.TransactionClient
type SiteRow = Omit<ShadowSite, 'shared' | 'createdAt' | 'version'> & { tenantId: string | null; createdAt: Date; version?: number }
type ObservationRow = Omit<ShadowObservation, 'receivedAt' | 'updatedAt' | 'submittedAt' | 'verifiedAt' | 'validatedAt'> & {
  receivedAt: Date; updatedAt: Date; submittedAt: Date | null; verifiedAt: Date | null; validatedAt: Date | null
}
const siteFields = Prisma.sql`id,code,label,type,address,lat,lng,location,"tenantId","createdAt"`
const observationFields = Prisma.sql`id,"siteId",status,version,"values","authorId","authorName","verifiedBy","validatedBy","receivedAt","updatedAt","submittedAt","verifiedAt","validatedAt"`
const siteDTO = (row: SiteRow): ShadowSite => {
  const { tenantId, ...site } = row
  return { ...site, version: row.version ?? 0, shared: tenantId === null, createdAt: row.createdAt.toISOString() }
}
const observationDTO = (row: ObservationRow): ShadowObservation => ({ ...row, receivedAt: row.receivedAt.toISOString(), updatedAt: row.updatedAt.toISOString(), submittedAt: row.submittedAt?.toISOString() ?? null, verifiedAt: row.verifiedAt?.toISOString() ?? null, validatedAt: row.validatedAt?.toISOString() ?? null })

export async function shadowActor(user: SessionUser | null, request: Request): Promise<ShadowActor> {
  if (!user) throw new ShadowError(401, 'Connexion requise.')
  if (user.role === 'SUPER_ADMIN') {
    const slug = new URL(request.url).searchParams.get('brand')
    const brand = slug ? await platformDb.brand.findUnique({ where: { slug }, select: { id: true, name: true } }) : null
    if (!brand) throw new ShadowError(400, 'Choisissez une enseigne pour consulter son espace Shadow Market.')
    return { user, tenantId: brand.id, tenantName: brand.name }
  }
  if (!user.tenantId || !allows(user.matrix, 'shadow')) throw new ShadowError(403, 'Accès Shadow Market requis.')
  return { user, tenantId: user.tenantId, tenantName: user.brandName ?? 'Votre enseigne' }
}
export function shadowPermission(actor: ShadowActor, action: 'create' | 'update' | 'manage' | 'export') {
  if (actor.user.role !== 'SUPER_ADMIN' && !allows(actor.user.matrix, 'shadow', action)) throw new ShadowError(403, 'Cette action nécessite une habilitation Shadow Market dans la Matrice.')
}

async function siteRow(tx: Transaction, actor: ShadowActor, id: string) {
  const [row] = await tx.$queryRaw<SiteRow[]>(Prisma.sql`SELECT ${siteFields} FROM "ShadowSiteV2" WHERE id=${id} AND ("tenantId"=${actor.tenantId} OR ("tenantId" IS NULL AND ${visibleNationalSite(Prisma.sql`"ShadowSiteV2".id`)}))`)
  if (!row) throw new ShadowError(404, 'Point introuvable dans votre espace.')
  const overlay = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: 'SHADOW_SITE', entityId: id } } })
  return { ...mergeCatalogValues(row, overlay?.values, ['label', 'type', 'address', 'lat', 'lng', 'location']), version: overlay?.version ?? 0 }
}
async function observationRow(tx: Transaction, actor: ShadowActor, id: string) {
  const [row] = await tx.$queryRaw<ObservationRow[]>(Prisma.sql`SELECT ${observationFields} FROM "ShadowObservationV2" WHERE id=${id} AND "tenantId"=${actor.tenantId}`)
  if (!row) throw new ShadowError(404, 'Observation introuvable dans votre espace.')
  return row
}
async function event(tx: Transaction, actor: ShadowActor, siteId: string, observationId: string | null, action: string, snapshot: unknown, reason = '') {
  await tx.$executeRaw`INSERT INTO "ShadowEventV2" (id,"tenantId","siteId","observationId","actorId","actorName",action,reason,snapshot)
    VALUES (${randomUUID()},${actor.tenantId},${siteId},${observationId},${actor.user.id},${actor.user.name},${action},${reason},${JSON.stringify(snapshot)}::jsonb)`
  await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.user.id, actorName: actor.user.name, entityType: 'SHADOW_OBSERVATION', entityId: observationId ?? siteId, action, before: {}, after: { siteId, observationId, reason, snapshot: snapshot as Prisma.InputJsonValue } } })
}

export async function shadowWorkspace(actor: ShadowActor) {
  const nommer = await nommeurShadow(actor.tenantId)
  return platformDb.$transaction(async tx => {
    const sites = await tx.$queryRaw<SiteRow[]>(Prisma.sql`SELECT ${siteFields} FROM "ShadowSiteV2" WHERE "tenantId"=${actor.tenantId} OR ("tenantId" IS NULL AND ${visibleNationalSite(Prisma.sql`"ShadowSiteV2".id`)}) ORDER BY "createdAt" DESC,id`)
    const observations = await tx.$queryRaw<ObservationRow[]>(Prisma.sql`SELECT ${observationFields} FROM "ShadowObservationV2" WHERE "tenantId"=${actor.tenantId} ORDER BY "receivedAt" DESC,id`)
    const overlays = await tx.tenantCatalogValue.findMany({ where: { tenantId: actor.tenantId, entityType: 'SHADOW_SITE' } })
    const bySite = new Map(overlays.map(overlay => [overlay.entityId, overlay]))
    const publicationByObservation = await shadowPublicationStates(tx, actor.tenantId)
    return { tenantName: actor.tenantName, publicationByObservation, sites: sites.map(site => { const overlay = bySite.get(site.id); return nommer(siteDTO({ ...mergeCatalogValues(site, overlay?.values, ['label', 'type', 'address', 'lat', 'lng', 'location']), version: overlay?.version ?? 0 })) }), observations: observations.map(observationDTO), permissions: Object.fromEntries((['create', 'update', 'manage', 'export'] as const).map(action => [action, actor.user.role === 'SUPER_ADMIN' || allows(actor.user.matrix, 'shadow', action)])) }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
}

export async function updateShadowSite(actor: ShadowActor, id: string, version: number, values: Omit<SiteInput, 'requestId'>) {
  shadowPermission(actor, 'update')
  const location = await locateAdministrativeArea(values.lat, values.lng)
  if (location.status === 'UNAVAILABLE') throw new ShadowError(503, 'Le découpage administratif est indisponible.')
  if (location.status === 'OUTSIDE') throw new ShadowError(400, 'Cette position se situe hors des limites tunisiennes fournies.')
  const nommer = await nommeurShadow(actor.tenantId)
  const territory = { positionAccuracyM: values.positionAccuracyM, positionCapturedAt: values.positionCapturedAt, status: location.status, datasetVersion: location.dataset?.version ?? null, governorates: location.governorates.map(({ code, name }) => ({ code, name })), delegations: location.delegations.map(({ code, name }) => ({ code, name })) }
  return platformDb.$transaction(async tx => {
    const site = await siteRow(tx, actor, id)
    if (site.version !== version) throw new ShadowError(409, 'Le point a changé. Rechargez-le avant d’enregistrer.')
    const key = { tenantId: actor.tenantId, entityType: 'SHADOW_SITE', entityId: id }
    const [base] = await tx.$queryRaw<SiteRow[]>(Prisma.sql`SELECT ${siteFields} FROM "ShadowSiteV2" WHERE id=${id}`)
    const previous = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    const patch = { ...objectValues(previous?.values) }
    for (const field of ['label', 'type', 'address'] as const) {
      if (values[field] !== site[field]) {
        if (values[field] === base[field]) delete patch[field]
        else patch[field] = values[field]
      }
    }
    if (values.lat !== site.lat || values.lng !== site.lng || values.positionAccuracyM !== site.location.positionAccuracyM || values.positionCapturedAt !== site.location.positionCapturedAt) {
      patch.lat = values.lat
      patch.lng = values.lng
      patch.location = territory
    }
    if (version === 0) await tx.tenantCatalogValue.create({ data: { ...key, kind: 'OVERRIDE', values: patch } })
    else {
      const changed = await tx.tenantCatalogValue.updateMany({ where: { ...key, version }, data: { values: patch, version: { increment: 1 } } })
      if (changed.count !== 1) throw new ShadowError(409, 'Le point a changé. Rechargez-le avant d’enregistrer.')
    }
    const updated = siteDTO(await siteRow(tx, actor, id))
    await event(tx, actor, id, null, 'SITE_UPDATED', { before: siteDTO(site), after: updated })
    return nommer(updated)
  })
}

export async function createShadowSite(actor: ShadowActor, input: SiteInput) {
  shadowPermission(actor, 'create')
  const location = await locateAdministrativeArea(input.lat, input.lng)
  if (location.status === 'UNAVAILABLE') throw new ShadowError(503, 'Le découpage administratif est indisponible. Réessayez après son rétablissement.')
  if (location.status === 'OUTSIDE') throw new ShadowError(400, 'Ce point se situe hors des limites tunisiennes fournies. Vérifiez les coordonnées.')
  const id = input.requestId, nommer = await nommeurShadow(actor.tenantId)
  return platformDb.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`
    const [existing] = await tx.$queryRaw<SiteRow[]>(Prisma.sql`SELECT ${siteFields} FROM "ShadowSiteV2" WHERE id=${id} AND "tenantId"=${actor.tenantId}`)
    if (existing) {
      if (existing.label !== input.label || existing.lat !== input.lat || existing.lng !== input.lng || existing.type !== input.type || existing.address !== input.address) throw new ShadowError(409, 'Cette clé de création a déjà été utilisée pour un autre contenu.')
      return nommer(siteDTO(await siteRow(tx, actor, id)))
    }
    const territory = { positionAccuracyM: input.positionAccuracyM, positionCapturedAt: input.positionCapturedAt, status: location.status, datasetVersion: location.dataset?.version ?? null, governorates: location.governorates.map(({ code, name }) => ({ code, name })), delegations: location.delegations.map(({ code, name }) => ({ code, name })) }
    const code = 'SM-' + id.replaceAll('-', '').slice(0, 12).toUpperCase()
    await tx.$executeRaw`INSERT INTO "ShadowSiteV2" (id,"tenantId","requestId",code,label,type,address,lat,lng,location)
      VALUES (${id},${actor.tenantId},${input.requestId},${code},${input.label},${input.type},${input.address},${input.lat},${input.lng},${JSON.stringify(territory)}::jsonb)`
    const row = await siteRow(tx, actor, id)
    await event(tx, actor, id, null, 'SITE_CREATED', siteDTO(row))
    return nommer(siteDTO(row))
  })
}

export async function createShadowObservation(actor: ShadowActor, input: { requestId: string; siteId: string; values: ObservationValues }) {
  shadowPermission(actor, 'create')
  return platformDb.$transaction(async tx => {
    const site = await siteRow(tx, actor, input.siteId)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.requestId}))`
    const [existing] = await tx.$queryRaw<ObservationRow[]>(Prisma.sql`SELECT ${observationFields} FROM "ShadowObservationV2" WHERE id=${input.requestId} AND "tenantId"=${actor.tenantId}`)
    if (existing) {
      if (existing.siteId !== input.siteId || JSON.stringify(observationInput.parse(existing.values)) !== JSON.stringify(input.values)) throw new ShadowError(409, 'Cette clé de création a déjà été utilisée pour un autre contenu.')
      return observationDTO(existing)
    }
    await tx.$executeRaw`INSERT INTO "ShadowObservationV2" (id,"tenantId","siteId","requestId","values","siteSnapshot","authorId","authorName")
      VALUES (${input.requestId},${actor.tenantId},${site.id},${input.requestId},${JSON.stringify(input.values)}::jsonb,${JSON.stringify(siteDTO(site))}::jsonb,${actor.user.id},${actor.user.name})`
    const row = await observationRow(tx, actor, input.requestId)
    await event(tx, actor, site.id, row.id, 'OBSERVATION_CREATED', observationDTO(row))
    return observationDTO(row)
  })
}

export async function updateShadowObservation(actor: ShadowActor, id: string, version: number, values: ObservationValues) {
  shadowPermission(actor, 'update')
  return platformDb.$transaction(async tx => {
    const row = await observationRow(tx, actor, id)
    if (row.authorId !== actor.user.id) throw new ShadowError(403, 'Seul l’auteur peut compléter son brouillon.')
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(row.status)) throw new ShadowError(409, 'Cette observation a été soumise ou finalisée. Créez un nouveau relevé.')
    const changed = await tx.$executeRaw`UPDATE "ShadowObservationV2" SET "values"=${JSON.stringify(values)}::jsonb,version=version+1,"updatedAt"=CURRENT_TIMESTAMP
      WHERE id=${id} AND "tenantId"=${actor.tenantId} AND version=${version} AND status=${row.status}`
    if (changed !== 1) throw new ShadowError(409, 'L’observation a changé. Rechargez-la avant d’enregistrer.')
    const updated = await observationRow(tx, actor, id)
    await event(tx, actor, row.siteId, id, 'OBSERVATION_UPDATED', observationDTO(updated))
    return observationDTO(updated)
  })
}

export async function actOnShadowObservation(actor: ShadowActor, id: string, input: ObservationAction) {
  shadowPermission(actor, input.action === 'SUBMIT' ? 'update' : 'manage')
  return platformDb.$transaction(async tx => {
    const row = await observationRow(tx, actor, id)
    if (input.action === 'SUBMIT' && row.authorId !== actor.user.id) throw new ShadowError(403, 'Seul l’auteur peut soumettre cette observation.')
    if (input.action !== 'SUBMIT' && row.authorId === actor.user.id) throw new ShadowError(403, 'Le contrôle doit être effectué par une autre personne que l’auteur.')
    const status = nextObservationStatus(row.status, input.action)
    if (!status) throw new ShadowError(409, 'Cette action ne correspond plus à l’état de l’observation.')
    if (input.action === 'SUBMIT') observationInput.parse(row.values)
    const now = new Date()
    const changed = await tx.$executeRaw`UPDATE "ShadowObservationV2" SET status=${status},version=version+1,"updatedAt"=${now},
      "submittedAt"=${input.action === 'SUBMIT' ? now : row.submittedAt},
      "verifiedAt"=${input.action === 'VERIFY' ? now : input.action === 'RETURN' ? null : row.verifiedAt},
      "verifiedBy"=${input.action === 'VERIFY' ? actor.user.id : input.action === 'RETURN' ? null : row.verifiedBy},
      "validatedAt"=${input.action === 'VALIDATE' ? now : row.validatedAt},
      "validatedBy"=${input.action === 'VALIDATE' ? actor.user.id : row.validatedBy}
      WHERE id=${id} AND "tenantId"=${actor.tenantId} AND version=${input.version} AND status=${row.status}`
    if (changed !== 1) throw new ShadowError(409, 'L’observation a changé. Rechargez-la avant de décider.')
    const updated = await observationRow(tx, actor, id)
    await event(tx, actor, row.siteId, id, input.action, observationDTO(updated), input.reason)
    return observationDTO(updated)
  })
}

export async function shadowSiteHistory(actor: ShadowActor, id: string) {
  await siteRow(platformDb, actor, id)
  const events = await platformDb.$queryRaw<(Omit<ShadowEvent, 'createdAt'> & { createdAt: Date })[]>`
    SELECT id,"observationId","actorName",action,reason,"createdAt" FROM "ShadowEventV2" WHERE "tenantId"=${actor.tenantId} AND "siteId"=${id} ORDER BY "createdAt" DESC,id`
  return events.map(event => ({ ...event, createdAt: event.createdAt.toISOString() }))
}
