import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"
import { REPORT_PLAN_KIND, REPORT_RUN_KIND, type MailMode } from "@/lib/report-programming"
import { REPORT_CENTER_KIND } from "@/lib/report-center"

const modeSchema = z.enum(["capture", "live"])
const stamp = z.iso.datetime()
const planSchema = z.object({
  name: z.string(), activeMode: modeSchema.nullable(), nextAt: stamp.nullable(),
  timing: z.object({ frequency: z.enum(["WEEKLY", "MONTHLY"]), day: z.number().int(), time: z.string() }),
  recipients: z.number().int().nonnegative(),
})
const deliveryStatus = z.enum(["PENDING", "SENDING", "CAPTURED", "ACCEPTED", "FAILED", "SKIPPED"])
const runSchema = z.object({
  name: z.string(), mode: z.enum(["capture", "live", "test"]), ready: z.boolean(),
  dueAt: stamp, leaseUntil: stamp.nullable(), retryAt: stamp.nullable(),
  generationAttempts: z.number().int().nonnegative(), error: z.string().nullable(), reportRecorded: z.boolean(),
  deliveries: z.array(z.object({ status: deliveryStatus, attempts: z.number().int().nonnegative(), failure: z.string().nullable() })),
})
type Run = z.infer<typeof runSchema>

export class ReportMonitoringError extends Error {}

export async function reportMonitoringTenants(db: PrismaClient) {
  const contracts = await db.saasContract.findMany({ select: { brandSlug: true } })
  return db.brand.findMany({
    where: { slug: { in: contracts.map(row => row.brandSlug) } },
    orderBy: { name: "asc" }, select: { id: true, name: true },
  })
}

function summarizeRun(run: Run, now: Date, configured: MailMode | null) {
  const counts = { PENDING: 0, SENDING: 0, CAPTURED: 0, ACCEPTED: 0, FAILED: 0, SKIPPED: 0 }
  const errors = new Set<string>()
  for (const delivery of run.deliveries) {
    counts[delivery.status]++
    if (delivery.failure && /^(Service e-mail · HTTP [1-5]\d{2}|Connexion au service d’envoi indisponible\.)$/.test(delivery.failure)) {
      errors.add(delivery.failure)
    }
  }
  const knownRunErrors = [
    "Le responsable a perdu l’accès à la source ou au périmètre.", "La programmation ou les autorisations ont changé.",
    "Fenêtre de reprise expirée.", "La génération du rapport a échoué.",
  ]
  if (run.error) errors.add(knownRunErrors.includes(run.error) ? run.error : "Une erreur a été consignée pour cette exécution.")
  const successes = counts.ACCEPTED + counts.CAPTURED
  const hasFailures = counts.FAILED > 0 || Boolean(run.error && !run.ready)
  let state: "WAITING" | "RUNNING" | "RETRY" | "MODE_UNAVAILABLE" | "FAILED" | "PARTIAL" | "ACCEPTED" | "CAPTURED" | "SKIPPED" | "UNCONFIRMED"
  if (run.ready) {
    if (run.mode !== configured) state = "MODE_UNAVAILABLE"
    else if (run.leaseUntil && Date.parse(run.leaseUntil) > now.getTime()) state = "RUNNING"
    else if (run.retryAt) state = "RETRY"
    else state = "WAITING"
  } else if (successes && (hasFailures || counts.SKIPPED)) state = "PARTIAL"
  else if (hasFailures) state = "FAILED"
  else if (counts.ACCEPTED) state = "ACCEPTED"
  else if (counts.CAPTURED) state = "CAPTURED"
  else if (counts.SKIPPED) state = "SKIPPED"
  else state = "UNCONFIRMED"
  return { name: run.name, mode: run.mode, dueAt: run.dueAt, retryAt: run.retryAt, generationAttempts: run.generationAttempts, reportRecorded: run.reportRecorded,
    attempts: run.deliveries.reduce((sum, row) => sum + row.attempts, 0), counts, state, errors: [...errors] }
}

export async function inspectReportProgramming(
  db: PrismaClient, tenantId: string, view: "plans" | "runs", page: number, configured: MailMode | null, now = new Date(),
) {
  const size = 25
  return db.$transaction(async tx => {
    const tenant = await tx.brand.findUnique({ where: { id: tenantId }, select: { id: true, name: true, slug: true } })
    if (!tenant || !await tx.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { id: true } })) {
      throw new ReportMonitoringError("Enseigne cliente introuvable.")
    }
    const [stats] = await tx.$queryRaw<{ plans: number; enabled: number; due: number; runs: number }[]>`
      SELECT count(*) FILTER (WHERE "entityType"=${REPORT_PLAN_KIND})::int AS plans,
        count(*) FILTER (WHERE "entityType"=${REPORT_PLAN_KIND} AND values->>'activeMode' IN ('capture','live'))::int AS enabled,
        count(*) FILTER (WHERE "entityType"=${REPORT_PLAN_KIND} AND values->>'activeMode' IN ('capture','live')
          AND values->>'nextAt' <= ${now.toISOString()})::int AS due,
        count(*) FILTER (WHERE "entityType"=${REPORT_RUN_KIND})::int AS runs
      FROM "TenantCatalogValue" WHERE "tenantId"=${tenantId} AND kind='PRIVATE'
        AND "entityType" IN (${REPORT_PLAN_KIND},${REPORT_RUN_KIND})
    `
    const base = Prisma.sql`FROM "TenantCatalogValue" p WHERE p."tenantId"=${tenantId} AND p.kind='PRIVATE'`
    const rows = view === "plans" ? await tx.$queryRaw<{ id: string; data: unknown }[]>`
      SELECT p."entityId" AS id, jsonb_build_object('name',values->'name','activeMode',values->'activeMode',
        'timing',values->'timing','nextAt',values->'nextAt',
        'recipients',CASE WHEN jsonb_typeof(values->'recipients')='array' THEN jsonb_array_length(values->'recipients') ELSE 0 END) AS data
      ${base} AND p."entityType"=${REPORT_PLAN_KIND}
      ORDER BY p."createdAt" DESC,p."entityId" DESC LIMIT ${size} OFFSET ${(page - 1) * size}
    ` : await tx.$queryRaw<{ id: string; data: unknown }[]>`
      SELECT p."entityId" AS id, jsonb_build_object('name',values->'name','mode',values->'mode',
        'dueAt',values->'dueAt','ready',values->'ready','leaseUntil',values->'leaseUntil','retryAt',values->'retryAt',
        'generationAttempts',values->'generationAttempts','error',values->'error',
        'reportRecorded',EXISTS (SELECT 1 FROM "TenantCatalogValue" report WHERE report."tenantId"=p."tenantId"
          AND report."entityType"=${REPORT_CENTER_KIND} AND report."entityId"=p.values->>'reportId' AND report.kind='PRIVATE'),
        'deliveries',COALESCE((SELECT jsonb_agg(jsonb_build_object('status',d->'status','attempts',d->'attempts',
          'failure',CASE WHEN d->>'status' IN ('FAILED','PENDING') THEN d->'message' END))
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(values->'deliveries')='array' THEN values->'deliveries' ELSE '[]'::jsonb END) d),'[]'::jsonb)) AS data
      ${base} AND p."entityType"=${REPORT_RUN_KIND}
      ORDER BY p."createdAt" DESC,p."entityId" DESC LIMIT ${size} OFFSET ${(page - 1) * size}
    `
    const plans = view === "plans" ? rows.flatMap(row => {
      const parsed = planSchema.safeParse(row.data)
      if (!parsed.success) return []
      const { nextAt, activeMode } = parsed.data
      return [{ id: row.id, ...parsed.data, due: Boolean(activeMode && nextAt && Date.parse(nextAt) <= now.getTime()),
        modeUnavailable: Boolean(activeMode && activeMode !== configured) }]
    }) : []
    const runs = view === "runs" ? rows.flatMap(row => {
      const parsed = runSchema.safeParse(row.data)
      return parsed.success ? [{ id: row.id, ...summarizeRun(parsed.data, now, configured) }] : []
    }) : []
    return { tenant: { id: tenant.id, name: tenant.name }, stats, configured, plans, runs,
      unreadable: rows.length - plans.length - runs.length, pageCount: Math.max(1, Math.ceil((view === "plans" ? stats.plans : stats.runs) / size)) }
  }, { isolationLevel: "RepeatableRead" })
}
