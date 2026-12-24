import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { managesCampaigns, missionActor } from "@/lib/missions-v2/access"
import { changeMissionFollowUp, getMissionFollowUp, tenantFollowUpInput } from "@/lib/missions-v2/platform-followup"
import { MissionWorkflowError } from "@/lib/missions-v2/workflow"
import { withMatrix } from "@/lib/tenant/matrix-route-guard"
import { withTenantErrors } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
type Context = { params: Promise<{ id: string }> }
const headers = { "Cache-Control": "private, no-store" }

async function handle(request: Request, context: Context) {
  const actor = missionActor(await getSessionUser())
  if (!managesCampaigns(actor)) return NextResponse.json({ error: "Pilotage des missions requis." }, { status: 403, headers })
  const { id } = await context.params
  try {
    if (request.method === "GET") {
      return NextResponse.json({ followUp: await getMissionFollowUp(platformDb, actor.tenantId, id) }, { headers })
    }
    const input = tenantFollowUpInput.safeParse(await request.json().catch(() => null))
    if (!input.success) return NextResponse.json({ error: "Indiquez un message de 5 à 500 caractères." }, { status: 400, headers })
    const followUp = await changeMissionFollowUp(platformDb, actor, {
      ...input.data, tenantId: actor.tenantId, campaignId: id, action: "ACKNOWLEDGE",
    })
    return NextResponse.json({ followUp }, { headers })
  } catch (error) {
    if (!(error instanceof MissionWorkflowError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
}

export const GET = withMatrix(withTenantErrors(handle))
export const PATCH = withMatrix(withTenantErrors(handle))
