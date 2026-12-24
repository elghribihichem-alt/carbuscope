import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { logPlatformChange } from '@/lib/platform-onboarding'
import { cleOption, COMPTAGE, COMPTAGES_COMMUNS, OPTION_COMPTAGES, optionActive } from '@/lib/tenant/comptages-routiers'
import { withPlatformSession } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

/** La console règle l'option et voit combien de fiches existent, jamais leurs chiffres : ils appartiennent à l'enseigne. */
export const GET = withPlatformSession(async () => {
  const contrats = await platformDb.saasContract.findMany({ select: { brandSlug: true } })
  const enseignes = await platformDb.brand.findMany({ where: { slug: { in: contrats.map(c => c.brandSlug) } }, select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] })
  const ids = enseignes.map(e => e.id)
  const [options, nombres] = await Promise.all([
    platformDb.tenantCatalogValue.findMany({ where: { tenantId: { in: ids }, entityType: OPTION_COMPTAGES }, select: { tenantId: true, values: true, version: true } }),
    platformDb.tenantCatalogValue.groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, entityType: COMPTAGE }, _count: { _all: true } }),
  ])
  const option = new Map(options.map(o => [o.tenantId, o])), nombre = new Map(nombres.map(n => [n.tenantId, n._count._all]))
  return NextResponse.json({
    enseignes: enseignes.map(e => ({ ...e, active: optionActive(option.get(e.id)?.values), version: option.get(e.id)?.version ?? 0, fiches: nombre.get(e.id) ?? 0 })),
    communs: COMPTAGES_COMMUNS,
  }, { headers })
})

const entree = z.object({ tenantId: z.string().min(1).max(150), active: z.boolean(), version: z.number().int().nonnegative() }).strict()
export const PATCH = withPlatformSession(async (request: Request) => {
  const lu = entree.safeParse(await request.json().catch(() => null))
  if (!lu.success) return NextResponse.json({ error: 'Action invalide.' }, { status: 400, headers })
  const actor = (await getSessionUser())!, { tenantId, active, version } = lu.data
  return platformDb.$transaction(async tx => {
    const enseigne = await tx.brand.findUnique({ where: { id: tenantId }, select: { id: true, slug: true } })
    if (!enseigne || !await tx.saasContract.findUnique({ where: { brandSlug: enseigne.slug }, select: { id: true } })) return NextResponse.json({ error: 'Enseigne cliente introuvable.' }, { status: 404, headers })
    const cle = cleOption(tenantId), avant = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: cle } })
    const conflit = () => NextResponse.json({ error: 'Ce réglage a changé. Actualisez la page.' }, { status: 409, headers })
    if ((avant?.version ?? 0) !== version) return conflit()
    if (avant) {
      const maj = await tx.tenantCatalogValue.updateMany({ where: { ...cle, version }, data: { values: { active }, version: { increment: 1 } } })
      if (!maj.count) return conflit()
    } else await tx.tenantCatalogValue.create({ data: { ...cle, kind: 'PRIVATE', values: { active } } })
    await logPlatformChange(tx, actor, enseigne, active ? 'ENABLE' : 'DISABLE', OPTION_COMPTAGES, tenantId, { active: optionActive(avant?.values) }, { active },
      `Trafic routier · comptages propres à l’enseigne ${active ? 'activés' : 'désactivés'}`)
    return NextResponse.json({ active, version: version + 1 }, { headers })
  })
})
