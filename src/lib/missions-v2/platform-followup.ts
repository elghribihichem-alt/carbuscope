import type { Prisma, PrismaClient } from "@prisma/client"
import { z } from "zod"
import { MissionWorkflowError, tunisDay } from "./workflow"

const entityType = "MISSION_PLATFORM_FOLLOWUP"
export const followUpSchema = z.object({
  state: z.enum(["REQUESTED", "ACKNOWLEDGED", "CLOSED"]),
  request: z.string(), response: z.string().nullable(), closing: z.string().nullable(),
  updatedAt: z.iso.datetime(), updatedBy: z.string(),
})
export type MissionFollowUp = z.infer<typeof followUpSchema> & { version: number }
const mutation = z.object({ version: z.number().int().nonnegative(), message: z.string().trim().min(5).max(500) })
export const platformFollowUpInput = mutation.extend({
  tenantId: z.string().min(1).max(150), campaignId: z.string().min(1).max(150),
  action: z.enum(["REQUEST", "CLOSE"]),
}).strict()
export const tenantFollowUpInput = mutation.extend({ version: z.number().int().positive() }).strict()
const followKey = (tenantId: string, campaignId: string) => ({ tenantId, entityType, entityId: campaignId })
type Actor = { id: string; name: string; email: string }
type Transition = z.infer<typeof platformFollowUpInput> | (z.infer<typeof tenantFollowUpInput> & {
  tenantId: string; campaignId: string; action: "ACKNOWLEDGE";
})

function read(row: { values: unknown; version: number } | null): MissionFollowUp | null {
  if (!row) return null
  const parsed = followUpSchema.safeParse(row.values)
  if (!parsed.success) throw new MissionWorkflowError("Le dossier de suivi est incomplet.")
  return { ...parsed.data, version: row.version }
}

export async function getMissionFollowUp(db: PrismaClient, tenantId: string, campaignId: string) {
  const exists = await db.missionCampaignV2.findFirst({ where: { tenantId, id: campaignId }, select: { id: true } })
  if (!exists) throw new MissionWorkflowError("Mission introuvable dans cette enseigne.", 404)
  return read(await db.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: followKey(tenantId, campaignId) } }))
}

export function changeMissionFollowUp(db: PrismaClient, actor: Actor, input: Transition) {
  return db.$transaction(async tx => {
    const [campaign] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "MissionCampaignV2" WHERE id=${input.campaignId} AND "tenantId"=${input.tenantId} FOR UPDATE
    `
    if (!campaign) throw new MissionWorkflowError("Mission introuvable dans cette enseigne.", 404)
    const key = followKey(input.tenantId, campaign.id)
    const previous = read(await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } }))
    if ((previous?.version ?? 0) !== input.version) throw new MissionWorkflowError("Le suivi a changé. Actualisez la mission.")
    const now = { updatedAt: new Date().toISOString(), updatedBy: actor.name }
    let next: z.infer<typeof followUpSchema>
    if (input.action === "REQUEST") {
      if (previous && previous.state !== "CLOSED") throw new MissionWorkflowError("Un suivi est déjà ouvert.")
      next = { ...now, state: "REQUESTED", request: input.message, response: null, closing: null }
    } else {
      if (!previous || previous.state === "CLOSED" || (input.action === "ACKNOWLEDGE" && previous.state !== "REQUESTED")) {
        throw new MissionWorkflowError("Cette action ne correspond plus à l’état du suivi.")
      }
      const { version: _version, ...prior } = previous
      next = input.action === "ACKNOWLEDGE" ? { ...prior, ...now, state: "ACKNOWLEDGED", response: input.message }
        : { ...prior, ...now, state: "CLOSED", closing: input.message }
    }
    await tx.tenantCatalogValue.upsert({
      where: { tenantId_entityType_entityId: key }, create: { ...key, kind: "PRIVATE", values: next },
      update: { values: next, version: { increment: 1 } },
    })
    const tenant = await tx.brand.findUniqueOrThrow({ where: { id: input.tenantId }, select: { slug: true } })
    const action = "PLATFORM_FOLLOWUP_" + next.state
    await tx.missionEventV2.create({ data: {
      tenantId: input.tenantId, campaignId: campaign.id, actorId: actor.id, action,
      payload: { from: previous?.state ?? null, to: next.state },
    } })
    await tx.tenantDataAudit.create({ data: {
      tenantId: input.tenantId, actorId: actor.id, actorName: actor.name, entityType, entityId: campaign.id, action,
      before: previous ?? {}, after: next,
    } })
    await tx.auditEvent.create({ data: {
      kind: "MODERATION", actor: actor.email, brandSlug: tenant.slug,
      message: `Mission ${campaign.id} · ${{ REQUESTED: "suivi demandé", ACKNOWLEDGED: "suivi pris en charge", CLOSED: "suivi clôturé" }[next.state]}`,
    } })
    return { ...next, version: input.version + 1 }
  })
}

export async function missionPlatformTenants(db: PrismaClient) {
  const brands = await db.saasContract.findMany({ select: { brandSlug: true } })
  return db.brand.findMany({ where: { slug: { in: brands.map(row => row.brandSlug) } }, select: { id: true, name: true }, orderBy: { name: "asc" } })
}

export async function inspectMissions(db: PrismaClient, tenantId: string, status: string | undefined, page: number, now = new Date()) {
  const size = 25
  return db.$transaction(async tx => {
    const tenant = await tx.brand.findUnique({ where: { id: tenantId }, select: { id: true, name: true, slug: true } })
    if (!tenant || !await tx.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { id: true } })) {
      throw new MissionWorkflowError("Enseigne cliente introuvable.", 404)
    }
    const where = { tenantId, ...(status ? { status } : {}) }
    const activeVisits: Prisma.MissionVisitV2WhereInput = { tenantId, status: { not: "CANCELLED" }, campaign: { tenantId, status: "LAUNCHED" } }
    const today = tunisDay(now)
    const [campaigns, total, active, overdue, backlog, workload] = await Promise.all([
      tx.missionCampaignV2.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: (page - 1) * size, take: size,
        select: { id: true, title: true, dateStart: true, dateEnd: true, status: true } }),
      tx.missionCampaignV2.count({ where }),
      tx.missionCampaignV2.count({ where: { tenantId, status: "LAUNCHED" } }),
      tx.missionCampaignV2.count({ where: { tenantId, status: "LAUNCHED", dateEnd: { lt: new Date(today + "T00:00:00Z") },
        visits: { some: { tenantId, status: { in: ["UNASSIGNED", "ASSIGNED", "IN_PROGRESS", "SUBMITTED", "CHANGES_REQUESTED"] } } } } }),
      tx.missionVisitV2.count({ where: { ...activeVisits, status: "SUBMITTED" } }),
      tx.missionVisitV2.groupBy({ by: ["assigneeId", "status"], where: { ...activeVisits, assigneeId: { not: null } }, _count: { _all: true } }),
    ])
    const ids = campaigns.map(row => row.id)
    const agentIds = [...new Set(workload.flatMap(row => row.assigneeId ? [row.assigneeId] : []))]
    const [totals, followups, people] = await Promise.all([
      tx.missionVisitV2.groupBy({ by: ["campaignId", "status"], where: { tenantId, campaignId: { in: ids } }, _count: { _all: true } }),
      tx.tenantCatalogValue.findMany({ where: { tenantId, entityType, entityId: { in: ids } }, select: { entityId: true, values: true, version: true } }),
      tx.user.findMany({ where: { tenantId, id: { in: agentIds } }, select: { id: true, name: true, active: true } }),
    ])
    const followUps = new Map(followups.map(row => [row.entityId, read(row)]))
    const perCampaign = new Map<string, Record<string, number>>()
    for (const row of totals) {
      const count = perCampaign.get(row.campaignId) ?? {}
      count[row.status] = row._count._all
      perCampaign.set(row.campaignId, count)
    }
    const perAgent = new Map<string, Record<string, number>>()
    for (const row of workload) {
      if (!row.assigneeId) continue
      const count = perAgent.get(row.assigneeId) ?? {}
      count[row.status] = row._count._all
      perAgent.set(row.assigneeId, count)
    }
    const agents = people.map(person => ({ ...person, visits: perAgent.get(person.id) ?? {} }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    return {
      tenant: { id: tenant.id, name: tenant.name }, stats: { active, overdue, backlog },
      campaigns: campaigns.map(row => ({ ...row, visits: perCampaign.get(row.id) ?? {}, followUp: followUps.get(row.id) ?? null })),
      agents, unavailableAssignments: agentIds.length - agents.length, pageCount: Math.max(1, Math.ceil(total / size)),
    }
  }, { isolationLevel: "RepeatableRead" })
}
