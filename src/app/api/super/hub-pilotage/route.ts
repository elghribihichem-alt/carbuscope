import { NextResponse } from "next/server"
import { z } from "zod"
import { platformDb } from "@/lib/db"
import { STUDY_STATES, type StudyState } from "@/lib/hub-studies"
import { HUB_PROVIDER_KIND } from "@/lib/tenant/hub-providers"
import { HUB_STUDY_KIND } from "@/lib/tenant/hub-studies"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const options = { headers: { "Cache-Control": "private, no-store" } }
const studyMetadata = z.object({
  status: z.custom<StudyState>(value => typeof value === "string" && Object.hasOwn(STUDY_STATES, value)),
  rootId: z.string().min(1),
  revision: z.number().int().positive(),
})
const providerMetadata = z.object({ archived: z.boolean() })

export const GET = withPlatformSession(async (req: Request) => {
  const query = new URL(req.url).searchParams
  const ids = query.getAll("tenantId")
  if ([...query.keys()].some(key => key !== "tenantId") || ids.length > 1 ||
      (ids.length === 1 && !z.string().trim().min(1).max(128).safeParse(ids[0]).success)) {
    return NextResponse.json({ error: "Référence d’enseigne invalide." }, { ...options, status: 400 })
  }
  const tenantId = ids[0]
  if (!tenantId) {
    const contracts = await platformDb.saasContract.findMany({ select: { brandSlug: true } })
    const tenants = await platformDb.brand.findMany({
      where: { slug: { in: contracts.map(contract => contract.brandSlug) } },
      select: { id: true, name: true }, orderBy: { name: "asc" },
    })
    return NextResponse.json({ tenants }, options)
  }

  const tenant = await platformDb.brand.findUnique({ where: { id: tenantId }, select: { slug: true } })
  const contract = tenant && await platformDb.saasContract.findUnique({
    where: { brandSlug: tenant.slug }, select: { id: true },
  })
  if (!contract) return NextResponse.json({ error: "Enseigne introuvable." }, { ...options, status: 404 })

  const records = await platformDb.tenantCatalogValue.findMany({
    where: { tenantId, kind: "PRIVATE", entityType: { in: [HUB_STUDY_KIND, HUB_PROVIDER_KIND] } },
    select: { entityType: true, values: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  })
  const currentStudies = new Map<string, { status: StudyState; revision: number }>()
  const providers = { active: 0, archived: 0 }
  let unreadable = 0
  for (const record of records) {
    if (record.entityType === HUB_PROVIDER_KIND) {
      const entry = providerMetadata.safeParse(record.values)
      if (!entry.success) { unreadable++; continue }
      providers[entry.data.archived ? "archived" : "active"]++
      continue
    }
    const entry = studyMetadata.safeParse(record.values)
    if (!entry.success) { unreadable++; continue }
    const { rootId, revision, status } = entry.data
    if (revision > (currentStudies.get(rootId)?.revision ?? 0)) currentStudies.set(rootId, { revision, status })
  }
  const studies: Record<StudyState, number> = { DRAFT: 0, IN_STUDY: 0, IN_REVIEW: 0, FINAL: 0, ARCHIVED: 0 }
  for (const { status } of currentStudies.values()) studies[status]++
  return NextResponse.json({
    tenantId, studies, providers, unreadable,
    updatedAt: records[0]?.updatedAt.toISOString() ?? null,
  }, options)
})
