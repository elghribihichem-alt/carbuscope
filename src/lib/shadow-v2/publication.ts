import { randomUUID } from "node:crypto"
import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"
import { observationInput, SHADOW_TYPES, siteInput } from "./contracts"
import { nommeurShadow } from "./lieux"
import { ShadowError, shadowPermission, type ShadowActor } from "./server"
import { publicationKind as kind, publicationStates } from "./publication-registry"

type State = typeof publicationStates[number]
const area = z.object({ code: z.string().max(40), name: z.string().max(100) })
const snapshot = siteInput.pick({ lat: true, lng: true, type: true }).extend({
  location: z.object({
    status: z.enum(["RESOLVED", "REVIEW"]), datasetVersion: z.string().max(150).nullable(),
    governorates: z.array(area).min(1), delegations: z.array(area),
  }),
}).strip()
const dossier = z.object({
  state: z.enum(publicationStates), originSiteId: z.string(), privateLabel: z.string(),
  snapshot, observationVersion: z.number().int().positive(), submittedAt: z.iso.datetime(),
  reason: z.string(), decidedAt: z.iso.datetime().nullable(), nationalId: z.string().uuid().nullable(),
})
type Dossier = z.infer<typeof dossier>
type DecisionActor = { id: string; name: string; email: string }
export const publicationSubmission = z.object({
  observationId: z.string().uuid(), version: z.number().int().positive(), consent: z.literal(true),
}).strict()
export const publicationDecision = z.object({
  tenantId: z.string().min(1).max(150), observationId: z.string().uuid(),
  version: z.number().int().positive(), action: z.enum(["PUBLISH", "DECLINE", "WITHDRAW"]),
  reason: z.string().trim().min(5).max(400),
}).strict()

function key(tenantId: string, observationId: string) {
  return { tenantId, entityType: kind, entityId: observationId }
}
function parseDossier(value: unknown) {
  const parsed = dossier.safeParse(value)
  if (!parsed.success) throw new ShadowError(409, "Le dossier de publication est incomplet.")
  return parsed.data
}
function publishedContent(value: Dossier["snapshot"]) {
  const label = SHADOW_TYPES.find(([type]) => type === value.type)?.[1] ?? "Point observé"
  return { ...value, label: `Point observé · ${label}` }
}
async function audit(
  tx: Prisma.TransactionClient, actor: DecisionActor, tenant: { id: string; slug: string },
  observationId: string, action: string, oldState: State | null, next: Dossier,
) {
  await tx.tenantDataAudit.create({ data: {
    tenantId: tenant.id, actorId: actor.id, actorName: actor.name, entityType: kind, entityId: observationId, action,
    before: { state: oldState }, after: { state: next.state, originSiteId: next.originSiteId, nationalId: next.nationalId, reason: next.reason },
  } })
  await tx.auditEvent.create({ data: {
    kind: "MODERATION", actor: actor.email, brandSlug: tenant.slug,
    message: `Shadow Market · ${observationId} · ${{ SUBMITTED: "publication proposée", PUBLISHED: "point publié", DECLINED: "publication refusée", WITHDRAWN: "point retiré" }[next.state]}`,
  } })
}

async function publicationCandidate(db: Prisma.TransactionClient, actor: ShadowActor, observationId: string, version: number, lock: boolean) {
  if (actor.user.role === "SUPER_ADMIN") throw new ShadowError(403, "La proposition doit venir d’une enseigne habilitée.")
  shadowPermission(actor, "manage")
  const [source] = await db.$queryRaw<{
      siteId: string; label: string; status: string; version: number; snapshot: unknown; values: unknown;
  }[]>`
      SELECT o."siteId",s.label,o.status,o.version,o."siteSnapshot" AS snapshot,o.values
      FROM "ShadowObservationV2" o JOIN "ShadowSiteV2" s ON s.id = o."siteId"
      WHERE o.id = ${observationId} AND o."tenantId" = ${actor.tenantId} AND s."tenantId" = ${actor.tenantId}
  `
  if (!source) throw new ShadowError(404, "Point privé introuvable dans votre enseigne.")
  if (source.status !== "VALIDATED" || source.version !== version) {
    throw new ShadowError(409, "Seul le constat validé affiché peut être proposé.")
  }
  if (!observationInput.safeParse(source.values).success) throw new ShadowError(422, "Le constat doit comporter une provenance exploitable.")
  const inspected = snapshot.safeParse(source.snapshot)
  if (!inspected.success || inspected.data.location.status !== "RESOLVED") {
    throw new ShadowError(422, "Validez un nouveau relevé dont le rattachement administratif est établi.")
  }
  if (lock) {
    // Le point source et le constat validé sont conservés en lecture seule.
    const scope = `shadow-publication:${actor.tenantId}:${source.siteId}`
    await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${scope}, 0))`
  }
  return { ...source, snapshot: inspected.data }
}

export async function previewShadowPublication(db: PrismaClient, actor: ShadowActor, observationId: string, version: number) {
  const candidate = await publicationCandidate(db, actor, observationId, version, false)
  return (await nommeurShadow(actor.tenantId))(publishedContent(candidate.snapshot))
}

export function submitShadowPublication(db: PrismaClient, actor: ShadowActor, input: z.infer<typeof publicationSubmission>) {
  return db.$transaction(async tx => {
    const source = await publicationCandidate(tx, actor, input.observationId, input.version, true)
    const recordKey = key(actor.tenantId, input.observationId)
    const known = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: recordKey } })
    if (known) return { state: parseDossier(known.values).state }
    const duplicate = await tx.tenantCatalogValue.findFirst({ where: {
      tenantId: actor.tenantId, entityType: kind,
      AND: [{ values: { path: ["originSiteId"], equals: source.siteId } },
        { OR: ["SUBMITTED", "PUBLISHED"].map(state => ({ values: { path: ["state"], equals: state } })) }],
    }, select: { entityId: true } })
    if (duplicate) throw new ShadowError(409, "Ce point fait déjà l’objet d’une demande en cours ou d’une publication.")
    const values: Dossier = {
      state: "SUBMITTED", originSiteId: source.siteId, privateLabel: source.label, snapshot: source.snapshot,
      observationVersion: source.version, submittedAt: new Date().toISOString(), decidedAt: null, reason: "", nationalId: null,
    }
    const tenant = await tx.brand.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { id: true, slug: true } })
    await tx.tenantCatalogValue.create({ data: { ...recordKey, kind: "PRIVATE", values } })
    await audit(tx, actor.user, tenant, input.observationId, "SUBMITTED", null, values)
    return { state: values.state }
  })
}

type PublicationRow = { observationId: string; tenantId: string; tenantName: string; version: number; values: unknown; evidence: unknown }
export async function listShadowPublications(db: PrismaClient, state: State | undefined, tenantId: string | undefined, page: number) {
  const limit = 30, nommer = await nommeurShadow(null)
  const brand = tenantId ? Prisma.sql`AND p."tenantId" = ${tenantId}` : Prisma.empty
  const filter = state ? Prisma.sql`AND p.values->>'state' = ${state}` : Prisma.empty
  const origin = Prisma.sql`FROM "TenantCatalogValue" p
    JOIN "Brand" b ON b.id = p."tenantId"
    JOIN "ShadowObservationV2" o ON o.id = p."entityId" AND o."tenantId" = p."tenantId"
    WHERE p."entityType" = ${kind} AND p.kind = 'PRIVATE' ${brand}`
  const [records, total, brands] = await db.$transaction([
    db.$queryRaw<PublicationRow[]>`
      SELECT p."entityId" AS "observationId", p."tenantId", b.name AS "tenantName", p.version, p.values, o.values AS evidence
      ${origin} ${filter} ORDER BY p."createdAt" DESC, p."entityId" DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}
    `,
    db.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count ${origin} ${filter}`,
    db.$queryRaw<{ id: string; name: string }[]>`
      SELECT DISTINCT b.id,b.name FROM "TenantCatalogValue" p JOIN "Brand" b ON b.id=p."tenantId"
      WHERE p."entityType"=${kind} ORDER BY b.name,b.id
    `,
  ], { isolationLevel: "RepeatableRead" })
  const rows = records.flatMap(({ values, evidence, ...identity }) => {
    const p = dossier.safeParse(values), source = observationInput.safeParse(evidence)
    if (!p.success) return []
    return [{ ...identity, ...p.data, national: nommer(publishedContent(p.data.snapshot)),
      evidence: source.success ? { activity: source.data.activity, observedAt: source.data.observedAt,
        sourceKind: source.data.sourceKind, reference: source.data.sourceReference, notes: source.data.notes, confidence: source.data.confidence } : null,
    }]
  })
  return { rows, brands, pageCount: Math.max(1, Math.ceil((total[0]?.count ?? 0) / limit)) }
}

export function decideShadowPublication(db: PrismaClient, actor: DecisionActor, input: z.infer<typeof publicationDecision>) {
  return db.$transaction(async tx => {
    const recordKey = key(input.tenantId, input.observationId)
    const [item] = await tx.$queryRaw<{ values: unknown; version: number }[]>`
      SELECT values,version FROM "TenantCatalogValue" WHERE "tenantId"=${recordKey.tenantId}
        AND "entityType"=${recordKey.entityType} AND "entityId"=${recordKey.entityId} FOR UPDATE
    `
    if (!item) throw new ShadowError(404, "Dossier introuvable dans cette enseigne.")
    const before = parseDossier(item.values)
    const expected = input.action === "WITHDRAW" ? "PUBLISHED" : "SUBMITTED"
    if (item.version !== input.version || before.state !== expected) throw new ShadowError(409, "Le dossier a changé. Actualisez le registre.")
    const state = { PUBLISH: "PUBLISHED", DECLINE: "DECLINED", WITHDRAW: "WITHDRAWN" }[input.action] as State
    const next: Dossier = { ...before, state, reason: input.reason, decidedAt: new Date().toISOString() }
    if (input.action === "PUBLISH") {
      const observation = await tx.shadowObservationV2.findFirst({
        where: { id: input.observationId, tenantId: input.tenantId, siteId: before.originSiteId, version: before.observationVersion, status: "VALIDATED" },
        select: { id: true, values: true, site: { select: { tenantId: true } } },
      })
      if (observation?.site.tenantId !== input.tenantId || !observationInput.safeParse(observation.values).success) {
        throw new ShadowError(409, "Le constat privé de la demande est indisponible.")
      }
      const content = publishedContent(before.snapshot)
      const id = randomUUID()
      const code = "SM-NAT-" + id.replaceAll("-", "").slice(0, 12).toUpperCase()
      const location = { ...content.location, positionAccuracyM: null, positionCapturedAt: null }
      await tx.$executeRaw`
        INSERT INTO "ShadowSiteV2" (id,"tenantId","requestId",code,label,type,address,lat,lng,location)
        VALUES (${id},NULL,${id},${code},${content.label},${content.type},'',${content.lat},${content.lng},${JSON.stringify(location)}::jsonb)
      `
      next.nationalId = id
    }
    const tenant = await tx.brand.findUniqueOrThrow({ where: { id: input.tenantId }, select: { id: true, slug: true } })
    await tx.tenantCatalogValue.update({
      where: { tenantId_entityType_entityId: recordKey }, data: { values: next, version: { increment: 1 } },
    })
    await audit(tx, actor, tenant, input.observationId, input.action, before.state, next)
    return { state, nationalId: next.nationalId }
  })
}

