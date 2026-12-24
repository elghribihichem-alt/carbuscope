import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"
import { CITIZEN_PROFILE_LIFETIME } from "@/lib/citizen"
import { ModerationError } from "@/lib/citizen-moderation"
import {invalidateSocle} from './tenant/socle-cache'

type Actor = { id: string; name: string; email: string }
const base = z.object({ id: z.string().min(1).max(120), version: z.number().int().nonnegative(), reason: z.string().trim().min(5).max(300) })
export const governanceInput = z.discriminatedUnion("resource", [
  base.extend({ resource: z.literal("reviews"), brandSlug: z.string().min(1).max(100), hidden: z.boolean() }).strict(),
  base.extend({ resource: z.literal("profiles"), suspended: z.boolean() }).strict(),
])
type Mutation = z.infer<typeof governanceInput>
const pageSize = 30

export async function refreshPublishedStationRating(tx: Prisma.TransactionClient, stationId: string) {
  const aggregate = await tx.review.aggregate({ where: { stationId, moderationHidden: false }, _avg: { rating: true }, _count: { _all: true } })
  invalidateSocle()
  return tx.station.update({
    where: { id: stationId },
    data: { rating: Math.round((aggregate._avg.rating ?? 0) * 10) / 10, reviewsCount: aggregate._count._all },
    select: { rating: true, reviewsCount: true },
  })
}

export function moderateCitizenGovernance(db: PrismaClient, actor: Actor, input: Mutation) {
  return db.$transaction(async tx => {
    if (input.resource === "profiles") {
      const cutoff = new Date(Date.now() - CITIZEN_PROFILE_LIFETIME)
      const changed = await tx.citizenProfile.updateMany({
        where: { id: input.id, active: true, createdAt: { gt: cutoff }, contributionSuspended: !input.suspended, moderationVersion: input.version },
        data: { contributionSuspended: input.suspended, moderationVersion: { increment: 1 } },
      })
      if (!changed.count) {
        const row = await tx.citizenProfile.findUnique({ where: { id: input.id }, select: { id: true } })
        if (!row) throw new ModerationError("Profil introuvable.", 404)
        throw new ModerationError("Ce profil est expiré, déconnecté ou a changé. Actualisez le registre.", 409)
      }
      await tx.auditEvent.create({ data: {
        kind: "MODERATION", actor: actor.email,
        message: `Profil citoyen ${input.id} · ${input.suspended ? "contributions suspendues" : "contributions rétablies"} · Motif ${input.reason}`,
      } })
      return { ok: true, version: input.version + 1 }
    }

    const [source] = await tx.$queryRaw<{ tenantId: string; stationId: string }[]>`
      SELECT b.id AS "tenantId", r."stationId" FROM "CitizenSubmission" s
      JOIN "Brand" b ON b.slug = s."brandSlug"
      JOIN "Review" r ON r.id = s."recordId" AND r."stationId" = s."stationId"
      WHERE s.kind = 'REVIEW' AND r.id = ${input.id} AND b.slug = ${input.brandSlug}
    `
    if (!source) throw new ModerationError("Avis citoyen introuvable dans ce périmètre.", 404)
    // Les nouvelles contributions et la modération recalculent la même note sous ce verrou.
    await tx.$queryRaw`SELECT id FROM "Station" WHERE id = ${source.stationId} FOR UPDATE`
    const changed = await tx.review.updateMany({
      where: { id: input.id, moderationHidden: !input.hidden, moderationVersion: input.version },
      data: { moderationHidden: input.hidden, moderationVersion: { increment: 1 } },
    })
    if (!changed.count) throw new ModerationError("Cet avis a changé. Actualisez le registre.", 409)
    const summary = await refreshPublishedStationRating(tx, source.stationId)
    const action = input.hidden ? "HIDE" : "RESTORE"
    await tx.tenantDataAudit.create({ data: {
      tenantId: source.tenantId, actorId: actor.id, actorName: actor.name, entityType: "CITIZEN_REVIEW", entityId: input.id,
      action, before: { hidden: !input.hidden }, after: { hidden: input.hidden, reason: input.reason, ...summary },
    } })
    await tx.auditEvent.create({ data: {
      kind: "MODERATION", actor: actor.email, brandSlug: input.brandSlug,
      message: `Avis citoyen ${input.id} · ${input.hidden ? "masqué" : "rétabli"} · Motif ${input.reason}`,
    } })
    return { ok: true, version: input.version + 1, summary }
  })
}

type GovernanceRow = {
  id: string; label: string; subject: string; comment: string; createdAt: Date
  restricted: boolean; actionable: boolean; version: number; brandSlug: string | null
}

export async function listCitizenGovernance(
  db: PrismaClient, resource: Mutation["resource"], page: number, restricted: boolean, brandSlug?: string, search?: string,
) {
  const cutoff = new Date(Date.now() - CITIZEN_PROFILE_LIFETIME)
  const brand = brandSlug ? Prisma.sql`AND b.slug = ${brandSlug}` : Prisma.empty
  const offset = (page - 1) * pageSize
  if (resource === "profiles") {
    const term = search ? Prisma.sql`AND (position(lower(${search}) in lower(p."displayName")) > 0 OR p.id = ${search})` : Prisma.empty
    const from = Prisma.sql`FROM "CitizenProfile" p WHERE p."contributionSuspended" = ${restricted} ${term}`
    const [rows, total] = await db.$transaction([
      db.$queryRaw<GovernanceRow[]>`
        SELECT p.id, p."displayName" AS label, p.id AS subject,
          (SELECT count(*) FROM "CitizenSubmission" s WHERE s."citizenId" = p.id)::text AS comment, p."createdAt",
          p."contributionSuspended" AS restricted, p.active AND p."createdAt" > ${cutoff} AS actionable,
          p."moderationVersion" AS version, NULL::text AS "brandSlug"
        ${from} ORDER BY p."createdAt" DESC, p.id DESC LIMIT ${pageSize} OFFSET ${offset}
      `,
      db.$queryRaw<{ count: number }[]>`SELECT count(*)::integer AS count ${from}`,
    ], { isolationLevel: "RepeatableRead" })
    return { rows, brands: [], pageCount: Math.max(1, Math.ceil((total[0]?.count ?? 0) / pageSize)) }
  }
  const from = Prisma.sql`FROM "CitizenSubmission" s
    JOIN "Brand" b ON b.slug = s."brandSlug"
    JOIN "Review" r ON r.id = s."recordId" AND r."stationId" = s."stationId"
    WHERE s.kind = 'REVIEW'`
  const where = Prisma.sql`AND r."moderationHidden" = ${restricted} ${brand}`
  const [rows, total, brands] = await db.$transaction([
    db.$queryRaw<GovernanceRow[]>`
      SELECT r.id, s."stationLabel" AS label, b.name || ' · ' || r.rating::text || ' / 5' || ' · ' || r.author AS subject, r.comment,
        s."createdAt", r."moderationHidden" AS restricted, true AS actionable, r."moderationVersion" AS version, b.slug AS "brandSlug"
      ${from} ${where} ORDER BY s."createdAt" DESC, r.id DESC LIMIT ${pageSize} OFFSET ${offset}
    `,
    db.$queryRaw<{ count: number }[]>`SELECT count(*)::integer AS count ${from} ${where}`,
    db.$queryRaw<{ slug: string; name: string }[]>`SELECT DISTINCT b.slug, b.name ${from} ORDER BY b.name, b.slug`,
  ], { isolationLevel: "RepeatableRead" })
  return { rows, brands, pageCount: Math.max(1, Math.ceil((total[0]?.count ?? 0) / pageSize)) }
}
