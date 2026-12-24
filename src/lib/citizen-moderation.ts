import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"

export const moderationInput = z.object({
  id: z.string().min(1).max(120),
  action: z.enum(["VALIDATE", "REJECT"]),
  reason: z.string().trim().min(5).max(300),
  brandSlug: z.string().min(1).max(100).optional(),
}).strict()

export class ModerationError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

type Actor = { id: string; name: string; email: string }
type Origin = { tenantId: string; brandSlug: string; stationId: string }

export function moderateContribution(db: PrismaClient, actor: Actor, input: z.infer<typeof moderationInput>, mobileOnly = false) {
  return db.$transaction(async tx => {
    const existing = await tx.contribution.findUnique({ where: { id: input.id } })
    if (!existing) throw new ModerationError("Signalement introuvable.", 404)
    const [origin] = await tx.$queryRaw<Origin[]>`
      SELECT b.id AS "tenantId", s."brandSlug", s."stationId"
      FROM "CitizenSubmission" s JOIN "Brand" b ON b.slug = s."brandSlug"
      WHERE s.kind = 'SIGNAL' AND s."recordId" = ${input.id}
    `
    if ((mobileOnly && !origin) || (input.brandSlug && origin?.brandSlug !== input.brandSlug)) {
      throw new ModerationError("Signalement introuvable dans ce périmètre.", 404)
    }
    if (existing.status !== "PENDING") throw new ModerationError("Ce signalement a déjà été examiné.", 409)

    const status = input.action === "VALIDATE" ? "VALIDATED" : "REJECTED"
    const updated = await tx.contribution.updateMany({
      where: { id: existing.id, status: "PENDING" }, data: { status, updatedAt: new Date() },
    })
    if (!updated.count) throw new ModerationError("Une autre personne vient de traiter ce signalement.", 409)

    const station = !origin && existing.stationCode ? await tx.station.findUnique({
      where: { code: existing.stationCode }, select: { brand: { select: { id: true, slug: true } } },
    }) : null
    const tenantId = origin?.tenantId ?? station?.brand?.id
    const brandSlug = origin?.brandSlug ?? station?.brand?.slug
    if (tenantId) await tx.tenantDataAudit.create({
      data: {
        tenantId, actorId: actor.id, actorName: actor.name, entityType: "CITIZEN_SIGNAL", entityId: existing.id,
        action: input.action, before: { status: existing.status }, after: { status, reason: input.reason, referenceChanged: false },
      },
    })
    await tx.auditEvent.create({
      data: {
        kind: "MODERATION", actor: actor.email, brandSlug,
        message: `Signalement ${existing.id} · ${status === "VALIDATED" ? "examiné" : "écarté"}${existing.stationCode ? ` · station ${existing.stationCode}` : ""}`,
      },
    })
    return { ok: true, status, referenceChanged: false }
  })
}

export const citizenSignalStatuses = ["PENDING", "VALIDATED", "REJECTED"] as const
type Status = typeof citizenSignalStatuses[number]
type SignalRow = {
  id: string; stationCode: string | null; stationLabel: string; brandSlug: string; brandName: string
  type: string; comment: string; status: Status; createdAt: Date; updatedAt: Date | null
}

export async function listCitizenSignals(db: PrismaClient, brandSlug: string | undefined, status: Status, page: number) {
  const limit = 30
  const brand = brandSlug ? Prisma.sql`AND s."brandSlug" = ${brandSlug}` : Prisma.empty
  const from = Prisma.sql`FROM "CitizenSubmission" s
    JOIN "Contribution" c ON c.id = s."recordId"
    JOIN "Brand" b ON b.slug = s."brandSlug"
    WHERE s.kind = 'SIGNAL'`
  const [rows, totals, brands] = await db.$transaction([
    db.$queryRaw<SignalRow[]>`
      SELECT c.id, c."stationCode", s."stationLabel", b.slug AS "brandSlug", b.name AS "brandName",
        c.type, c.comment, c.status, s."createdAt", c."updatedAt"
      ${from} ${brand} AND c.status = ${status}
      ORDER BY s."createdAt" DESC, c.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}
    `,
    db.$queryRaw<{ status: Status; total: number }[]>`
      SELECT c.status, count(*)::integer AS total ${from} ${brand} GROUP BY c.status
    `,
    db.$queryRaw<{ slug: string; name: string }[]>`
      SELECT DISTINCT b.slug, b.name ${from} ORDER BY b.name, b.slug
    `,
  ], { isolationLevel: "RepeatableRead" })
  const counts = { PENDING: 0, VALIDATED: 0, REJECTED: 0 }
  for (const row of totals) if (citizenSignalStatuses.includes(row.status)) counts[row.status] = row.total
  return { rows, counts, brands, page, pageCount: Math.max(1, Math.ceil(counts[status] / limit)) }
}
