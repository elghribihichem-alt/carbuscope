import { z } from "zod"
import { platformDb } from "@/lib/db"
import { previewShadowPublication, publicationSubmission, submitShadowPublication } from "@/lib/shadow-v2/publication"
import { shadowRoute } from "@/lib/shadow-v2/route"

export const dynamic = "force-dynamic"
const preview = z.object({ observationId: z.string().uuid(), version: z.coerce.number().int().positive() })
export const GET = shadowRoute(async (request, actor) => {
  const input = preview.parse(Object.fromEntries(new URL(request.url).searchParams))
  return previewShadowPublication(platformDb, actor, input.observationId, input.version)
})
export const POST = shadowRoute(async (request, actor) =>
  submitShadowPublication(platformDb, actor, publicationSubmission.parse(await request.json())))
