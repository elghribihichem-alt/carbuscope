import { NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { platformDb } from "@/lib/db"
import { logPlatformChange } from "@/lib/platform-onboarding"
import { MATRIX_MODULES } from "@/lib/tenant/matrix-policy"
import { PLATFORM_MODULE_POLICY, platformModuleKey, readDisabledModules } from "@/lib/tenant/platform-module-policy"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"
const responseOptions = { headers: { "Cache-Control": "private, no-store" } }

export const GET = withPlatformSession(async () => {
  const contracts = await platformDb.saasContract.findMany({ select: { brandSlug: true, status: true } })
  const status = new Map(contracts.map(row => [row.brandSlug, row.status]))
  const [tenants, policies] = await Promise.all([
    platformDb.brand.findMany({
      where: { slug: { in: [...status.keys()] } }, orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true, color: true },
    }),
    platformDb.tenantCatalogValue.findMany({ where: { entityType: PLATFORM_MODULE_POLICY }, select: { tenantId: true, entityId: true, values: true, version: true } }),
  ])
  const tenantIds = tenants.map(tenant => tenant.id)
  const configurations = await platformDb.tenantAccessConfig.findMany({ where: { tenantId: { in: tenantIds } }, select: { tenantId: true, disabledModules: true } })
  const local = new Map(configurations.map(row => [row.tenantId, readDisabledModules(row.disabledModules)]))
  const global = new Map(policies.filter(row => row.tenantId === row.entityId).map(row => [row.tenantId, row]))
  return NextResponse.json({ tenants: tenants.map(tenant => ({
    ...tenant,
    contractStatus: status.get(tenant.slug),
    localDisabled: local.get(tenant.id) ?? [],
    platformDisabled: readDisabledModules(global.get(tenant.id)?.values),
    version: global.get(tenant.id)?.version ?? 0,
  })) }, responseOptions)
})

const patch = z.object({
  tenantId: z.string().min(1).max(128),
  module: z.enum(MATRIX_MODULES.map(([id]) => id)).exclude(["matrix"]),
  disabled: z.boolean(),
  version: z.number().int().nonnegative(),
}).strict()

export const PATCH = withPlatformSession(async (req: Request) => {
  const parsed = patch.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Action de pilotage invalide." }, { status: 400 })
  const actor = (await getSessionUser())!
  const { tenantId, module, disabled, version } = parsed.data

  return platformDb.$transaction(async tx => {
    const tenant = await tx.brand.findUnique({ where: { id: tenantId }, select: { id: true, slug: true } })
    if (!tenant || !await tx.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { id: true } })) {
      return NextResponse.json({ error: "Enseigne cliente introuvable." }, { status: 404 })
    }
    const key = platformModuleKey(tenantId)
    const policy = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    const conflict = () => NextResponse.json({ error: "Les accès ont changé. Actualisez le registre." }, { status: 409 })
    if ((policy?.version ?? 0) !== version) return conflict()
    const previous = readDisabledModules(policy?.values)
    if (previous.includes(module) === disabled) return NextResponse.json({ version, platformDisabled: previous })
    const next = disabled ? [...previous, module] : previous.filter(id => id !== module)
    if (policy) {
      const updated = await tx.tenantCatalogValue.updateMany({
        where: { ...key, version }, data: { values: next, version: { increment: 1 } },
      })
      if (!updated.count) return conflict()
    } else {
      await tx.tenantCatalogValue.create({ data: { ...key, kind: "PRIVATE", values: next } })
    }
    const label = MATRIX_MODULES.find(([id]) => id === module)?.[1] ?? module
    await logPlatformChange(tx, actor, tenant, disabled ? "DISABLE" : "ENABLE", PLATFORM_MODULE_POLICY, module,
      { disabled: !disabled }, { disabled }, `${label} · ${disabled ? "accès suspendu par la plateforme" : "suspension plateforme levée"}`)
    return NextResponse.json({ version: version + 1, platformDisabled: next })
  })
})
