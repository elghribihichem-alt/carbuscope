import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { inspectTraffic, saveTrafficQuality, trafficQualityInput, trafficTenants, TrafficPlatformError } from "@/lib/platform-traffic"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }

export const GET = withPlatformSession(async (request: Request) => {
  const tenantId = new URL(request.url).searchParams.get("tenantId")
  if (tenantId === null) return NextResponse.json({ tenants: await trafficTenants(platformDb) }, { headers })
  if (!z.string().min(1).max(150).safeParse(tenantId).success) {
    return NextResponse.json({ error: "Sélection d’enseigne invalide." }, { headers, status: 400 })
  }
  try {
    return NextResponse.json(await inspectTraffic(platformDb, tenantId), { headers })
  } catch (error) {
    if (!(error instanceof TrafficPlatformError)) throw error
    return NextResponse.json({ error: error.message }, { headers, status: error.status })
  }
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const input = trafficQualityInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "Vérifiez la fiche et le motif du contrôle." }, { headers, status: 400 })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json(await saveTrafficQuality(platformDb, actor, input.data), { headers })
  } catch (error) {
    if (!(error instanceof TrafficPlatformError)) throw error
    return NextResponse.json({ error: error.message }, { headers, status: error.status })
  }
})
