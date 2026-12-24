import { NextResponse } from "next/server"
import { z } from "zod"
import { platformDb } from "@/lib/db"
import { blocksTenantAccess } from "@/lib/tenant/contract-access"
import { resolveMatrixAccess } from "@/lib/tenant/matrix"
import { allows } from "@/lib/tenant/matrix-policy"
import { withPlatformSession } from "@/lib/tenant/route-errors"
import { loadTenantStations } from "@/lib/tenant/stations"

export const dynamic = "force-dynamic"

const pageSize = 50
const id = z.string().min(1).max(128)
const querySchema = z.object({
  tenantId: id.optional(), accountId: id.optional(),
  scope: z.enum(["own", "all", "competitors"]).default("own"),
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
}).strict()
const options = { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr")

export const GET = withPlatformSession(async (request: Request) => {
  const params = new URL(request.url).searchParams
  const parsed = querySchema.safeParse(Object.fromEntries(params))
  if (!parsed.success || new Set(params.keys()).size !== params.size) {
    return NextResponse.json({ error: "Filtres du registre invalides." }, { ...options, status: 400 })
  }
  const { tenantId, accountId, scope, search, page } = parsed.data
  if (!tenantId) {
    if (params.size) return NextResponse.json({ error: "Sélectionnez une enseigne." }, { ...options, status: 400 })
    const contracts = await platformDb.saasContract.findMany({ select: { brandSlug: true } })
    const tenants = await platformDb.brand.findMany({
      where: { slug: { in: contracts.map(contract => contract.brandSlug) } },
      select: { id: true, name: true }, orderBy: { name: "asc" },
    })
    return NextResponse.json({ tenants }, options)
  }

  const tenant = await platformDb.brand.findUnique({ where: { id: tenantId }, select: { name: true, slug: true } })
  const contract = tenant && await platformDb.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { status: true } })
  if (!tenant || !contract) return NextResponse.json({ error: "Enseigne introuvable." }, { ...options, status: 404 })

  const memberships = await platformDb.tenantMemberAccess.findMany({
    where: { tenantId, enabled: true, profile: { tenantId }, user: { tenantId, active: true, role: { not: "SUPER_ADMIN" } } },
    select: {
      isOwner: true, profile: { select: { name: true } },
      user: { select: { id: true, name: true, email: true, role: true, totpEnabled: true } },
    },
    orderBy: [{ isOwner: "desc" }, { user: { name: "asc" } }, { userId: "asc" }],
  })
  const accounts = memberships.map(({ user, profile }) => ({ id: user.id, name: user.name, profile: profile.name }))
  const member = accountId ? memberships.find(({ user }) => user.id === accountId) : memberships[0]
  if (accountId && !member) return NextResponse.json({ error: "Compte introuvable dans cette enseigne." }, { ...options, status: 404 })

  const context = { tenantId, accounts, accountId: member?.user.id ?? null }
  if (blocksTenantAccess(contract.status)) return NextResponse.json({ ...context, state: "contract-blocked" }, options)
  if (!member) return NextResponse.json({ ...context, state: "no-account" }, options)
  const actor = { ...member.user, tenantId, brandSlug: tenant.slug, brandName: tenant.name, spaces: ["portail"] }
  const matrix = await resolveMatrixAccess(platformDb, actor)
  if (!allows(matrix, "stations")) return NextResponse.json({ ...context, state: "module-blocked" }, options)

  const network = await loadTenantStations({ ...actor, matrix })
  const term = fold(search)
  const matches = network.filter(station => {
    const own = station.brand?.slug === tenant.slug
    if (scope !== "all" && (scope === "own" ? !own : own)) return false
    return !term || [station.name, station.code, station.address, station.gouvernorat, station.delegation, station.brand?.name ?? ""].some(value => fold(value).includes(term))
  }).sort((a, b) => a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id))

  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * pageSize
  const rows = matches.slice(start, start + pageSize).map(station => ({
    id: station.id, code: station.code, name: station.name, brand: station.brand?.name ?? null,
    governorate: station.gouvernorat, delegation: station.delegation, address: station.address, status: station.status,
  }))
  return NextResponse.json({ ...context, state: "ready", rows, total: matches.length, page: currentPage, pageCount }, options)
})
