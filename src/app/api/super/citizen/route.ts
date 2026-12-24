import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { citizenSignalStatuses, listCitizenSignals, moderateContribution, moderationInput, ModerationError } from "@/lib/citizen-moderation"
import { platformDb } from "@/lib/db"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const response = { headers: { "Cache-Control": "private, no-store" } }
const params = z.object({
  brand: z.string().min(1).max(100).optional(),
  status: z.enum(citizenSignalStatuses).default("PENDING"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const GET = withPlatformSession(async (request: Request) => {
  const filters = params.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!filters.success) return NextResponse.json({ error: "Filtre de modération invalide." }, { ...response, status: 400 })
  const { brand, status, page } = filters.data
  return NextResponse.json(await listCitizenSignals(platformDb, brand, status, page), response)
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const parsed = moderationInput.required({ brandSlug: true }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Indiquez un motif de 5 à 300 caractères." }, { ...response, status: 400 })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json(await moderateContribution(platformDb, actor, parsed.data, true), response)
  } catch (error) {
    if (!(error instanceof ModerationError)) throw error
    return NextResponse.json({ error: error.message }, { ...response, status: error.status })
  }
})
