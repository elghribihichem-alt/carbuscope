import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { SharedStationError } from "@/lib/shared-station-edit"
import { correctionInput, correctionStates, listStationCorrections, recordStationCorrection } from "@/lib/station-corrections"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }
const query = z.object({
  brand: z.string().min(1).max(100).optional(), state: z.enum(correctionStates).default("PENDING"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const GET = withPlatformSession(async (request: Request) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return NextResponse.json({ error: "Filtres de correction invalides." }, { status: 400, headers })
  const { brand, state, page } = parsed.data
  return NextResponse.json(await listStationCorrections(platformDb, state, brand, page), { headers })
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const input = correctionInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "Vérifiez le motif, la source et le champ à corriger." }, { status: 400, headers })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json(await recordStationCorrection(platformDb, actor, input.data), { headers })
  } catch (error) {
    if (!(error instanceof SharedStationError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
})
