import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { governanceInput, listCitizenGovernance, moderateCitizenGovernance } from "@/lib/citizen-governance"
import { ModerationError } from "@/lib/citizen-moderation"
import { platformDb } from "@/lib/db"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const response = { headers: { "Cache-Control": "private, no-store" } }
const query = z.object({
  resource: z.enum(["reviews", "profiles"]),
  restricted: z.enum(["true", "false"]).default("false"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  brand: z.string().min(1).max(100).optional(),
  search: z.string().trim().max(120).optional(),
})

export const GET = withPlatformSession(async (request: Request) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return NextResponse.json({ error: "Filtres invalides." }, { ...response, status: 400 })
  const { resource, restricted, page, brand, search } = parsed.data
  return NextResponse.json(await listCitizenGovernance(platformDb, resource, page, restricted === "true", brand, search), response)
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const parsed = governanceInput.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Vérifiez la sélection et le motif de 5 à 300 caractères." }, { ...response, status: 400 })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json(await moderateCitizenGovernance(platformDb, actor, parsed.data), response)
  } catch (error) {
    if (!(error instanceof ModerationError)) throw error
    return NextResponse.json({ error: error.message }, { ...response, status: error.status })
  }
})
