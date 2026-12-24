import { NextResponse } from "next/server"
import { z } from "zod"
import { platformDb } from "@/lib/db"
import { reportMailMode } from "@/lib/report-mail"
import { inspectReportProgramming, reportMonitoringTenants, ReportMonitoringError } from "@/lib/tenant/report-monitoring"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }
const query = z.object({
  tenantId: z.string().min(1).max(150).optional(),
  view: z.enum(["plans", "runs"]).default("plans"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const GET = withPlatformSession(async (request: Request) => {
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return NextResponse.json({ error: "Filtres invalides." }, { status: 400, headers })
  const { tenantId, view, page } = input.data
  try {
    return NextResponse.json(tenantId ? await inspectReportProgramming(platformDb, tenantId, view, page, reportMailMode())
      : { tenants: await reportMonitoringTenants(platformDb), configured: reportMailMode() }, { headers })
  } catch (error) {
    if (!(error instanceof ReportMonitoringError)) throw error
    return NextResponse.json({ error: error.message }, { status: 404, headers })
  }
})
