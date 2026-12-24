import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"
import { patchSharedStation, SharedStationError } from "@/lib/shared-station-edit"
import { stationPatch } from "@/lib/tenant/stations"

const correctionRecord = "STATION_REFERENCE_CORRECTION"
export const correctionStates = ["PENDING", "APPLIED", "DISMISSED", "DEFERRED"] as const
type State = typeof correctionStates[number]
const values = stationPatch.pick({ name: true, address: true, status: true, open24: true, open7j: true }).strict()
const base = z.object({
  id: z.string().min(1).max(120), brandSlug: z.string().min(1).max(100),
  version: z.number().int().nonnegative(), reason: z.string().trim().min(5).max(400),
})
export const correctionInput = z.discriminatedUnion("action", [
  base.extend({
    action: z.literal("APPLIED"), patch: values.refine(patch => Object.keys(patch).length > 0),
    source: z.string().trim().min(5).max(300), stationVersion: z.string().min(1).max(60),
  }).strict(),
  base.extend({ action: z.enum(["DISMISSED", "DEFERRED"]) }).strict(),
])

type Row = {
  id: string; brandSlug: string; brandName: string; stationLabel: string; stationCode: string | null;
  comment: string; submittedAt: Date; state: State; version: number;
  previousReason: string | null; previousSource: string | null; stationUpdatedAt: Date | null; lastVerified: Date | null;
  station: { name: string; address: string; status: string; open24: boolean; open7j: boolean;
    } | null;
}

export async function listStationCorrections(db: PrismaClient, state: State, brandSlug: string | undefined, page: number) {
  const pageSize = 30
  const brand = brandSlug ? Prisma.sql`AND b.slug = ${brandSlug}` : Prisma.empty
  const status = Prisma.sql`COALESCE(r.values->>'state', 'PENDING')`
  const origin = Prisma.sql`FROM "CitizenSubmission" s
    JOIN "Contribution" c ON c.id = s."recordId" AND c.type = 'REFERENCE'
    JOIN "Brand" b ON b.slug = s."brandSlug"
    LEFT JOIN "TenantCatalogValue" r ON r."tenantId" = b.id
      AND r."entityType" = ${correctionRecord} AND r."entityId" = c.id`
  const [rows, counts, brands] = await db.$transaction([
    db.$queryRaw<Row[]>`
      SELECT c.id, b.slug AS "brandSlug", b.name AS "brandName", s."stationLabel", c."stationCode",
        c.comment, s."createdAt" AS "submittedAt", ${status} AS state, COALESCE(r.version, 0) AS version,
        r.values->>'reason' AS "previousReason", r.values->>'source' AS "previousSource", p."updatedAt" AS "stationUpdatedAt", p."lastVerified",
        CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('name',p.name,'address',p.address,
          'status',p.status,'open24',p.open24,'open7j',p.open7j) END AS station
      ${origin} LEFT JOIN "Station" p ON p.id = s."stationId" AND p."brandId" = b.id
      WHERE s.kind = 'SIGNAL' ${brand} AND ${status} = ${state}
      ORDER BY s."createdAt" DESC, c.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `,
    db.$queryRaw<{ state: State; total: number }[]>`
      SELECT ${status} AS state, count(*)::int AS total ${origin}
      WHERE s.kind = 'SIGNAL' ${brand} GROUP BY 1
    `,
    db.$queryRaw<{ slug: string; name: string }[]>`
      SELECT DISTINCT b.slug,b.name ${origin} WHERE s.kind = 'SIGNAL' ORDER BY b.name,b.slug
    `,
  ], { isolationLevel: "RepeatableRead" })
  const totals: Record<State, number> = { PENDING: 0, APPLIED: 0, DISMISSED: 0, DEFERRED: 0 }
  for (const row of counts) if (correctionStates.includes(row.state)) totals[row.state] = row.total
  return { rows, totals, brands, pageCount: Math.max(1, Math.ceil(totals[state] / pageSize)) }
}

export function recordStationCorrection(db: PrismaClient, actor: { id: string; name: string; email: string }, input: z.infer<typeof correctionInput>) {
  return db.$transaction(async tx => {
    const [origin] = await tx.$queryRaw<{ tenantId: string; stationId: string }[]>`
      SELECT b.id AS "tenantId", s."stationId"
      FROM "CitizenSubmission" s JOIN "Contribution" c ON c.id = s."recordId"
      JOIN "Brand" b ON b.slug = s."brandSlug"
      WHERE s.kind = 'SIGNAL' AND c.type = 'REFERENCE' AND c.id = ${input.id} AND b.slug = ${input.brandSlug}
      FOR UPDATE OF c
    `
    if (!origin) throw new SharedStationError("Demande de correction introuvable dans cette enseigne.", 404)
    const key = { tenantId: origin.tenantId, entityType: correctionRecord, entityId: input.id }
    const existing = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    const prior = existing?.values as { state?: State } | null
    if ((existing?.version ?? 0) !== input.version || prior?.state === "APPLIED" || prior?.state === "DISMISSED") {
      throw new SharedStationError("Cette demande a changé. Actualisez le registre.", 409)
    }
    let changes: Awaited<ReturnType<typeof patchSharedStation>>["changes"] = []
    if (input.action === "APPLIED") {
      // A station transferred after intake must not be corrected under its former enseigne.
      const [locked] = await tx.$queryRaw<{ brandId: string | null }[]>`
        SELECT "brandId" FROM "Station" WHERE id = ${origin.stationId} FOR UPDATE
      `
      if (locked?.brandId !== origin.tenantId) throw new SharedStationError("La station ne relève plus de l’enseigne de cette demande.", 409)
      const result = await patchSharedStation(tx, origin.stationId, input.patch, actor.name, { expectedVersion: input.stationVersion, requireChange: true })
      changes = result.changes
    }
    if (input.action !== "DEFERRED") await tx.contribution.updateMany({
      where: { id: input.id, status: "PENDING" },
      data: { status: input.action === "APPLIED" ? "VALIDATED" : "REJECTED", updatedAt: new Date() },
    })
    const note = {
      state: input.action, reason: input.reason, stationId: origin.stationId, changes,
      ...(input.action === "APPLIED" ? { source: input.source } : {}),
    }
    await tx.tenantCatalogValue.upsert({
      where: { tenantId_entityType_entityId: key }, create: { ...key, kind: "PRIVATE", values: note },
      update: { values: note, version: { increment: 1 } },
    })
    await tx.tenantDataAudit.create({ data: {
      tenantId: origin.tenantId, actorId: actor.id, actorName: actor.name, entityType: correctionRecord,
      entityId: input.id, action: input.action, before: existing?.values ?? {}, after: note,
    } })
    await tx.auditEvent.create({ data: {
      kind: "MODERATION", actor: actor.email, brandSlug: input.brandSlug,
      message: `Demande de correction ${input.id} · station ${origin.stationId} · ${{ APPLIED: "correction appliquée", DISMISSED: "classée", DEFERRED: "à vérifier" }[input.action]}`,
    } })
    return { ok: true, changes: changes.length }
  })
}
