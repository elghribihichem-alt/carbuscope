import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { decideShadowPublication, listShadowPublications, publicationDecision } from "@/lib/shadow-v2/publication"
import { publicationStates } from "@/lib/shadow-v2/publication-registry"
import { ShadowError } from "@/lib/shadow-v2/server"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }
const query = z.object({
  state: z.enum(publicationStates).default("SUBMITTED"), tenantId: z.string().min(1).max(150).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const GET = withPlatformSession(async (request: Request) => {
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return NextResponse.json({ error: "Filtres invalides." }, { status: 400, headers })
  const { state, tenantId, page } = input.data
  return NextResponse.json(await listShadowPublications(platformDb, state, tenantId, page), { headers })
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const input = publicationDecision.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "Vérifiez la sélection et le motif de la décision." }, { status: 400, headers })
  const actor = (await getSessionUser())!
  try {
    return NextResponse.json(await decideShadowPublication(platformDb, actor, input.data), { headers })
  } catch (error) {
    if (!(error instanceof ShadowError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
})
