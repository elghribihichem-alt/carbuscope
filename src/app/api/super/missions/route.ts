import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { campaignStatus } from "@/lib/missions-v2/contracts"
import { changeMissionFollowUp, inspectMissions, missionPlatformTenants, platformFollowUpInput } from "@/lib/missions-v2/platform-followup"
import { MissionWorkflowError } from "@/lib/missions-v2/workflow"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }
const query = z.object({
  tenantId: z.string().min(1).max(150).optional(),
  status: campaignStatus.optional(), page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const GET = withPlatformSession(async (request: Request) => {
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return NextResponse.json({ error: "Filtres invalides." }, { status: 400, headers })
  const { tenantId, status, page } = input.data
  try {
    return NextResponse.json(tenantId ? await inspectMissions(platformDb, tenantId, status, page)
      : { tenants: await missionPlatformTenants(platformDb) }, { headers })
  } catch (error) {
    if (!(error instanceof MissionWorkflowError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const input = platformFollowUpInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "Vérifiez le motif et la version du suivi." }, { status: 400, headers })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json({ followUp: await changeMissionFollowUp(platformDb, actor, input.data) }, { headers })
  } catch (error) {
    if (!(error instanceof MissionWorkflowError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
})
