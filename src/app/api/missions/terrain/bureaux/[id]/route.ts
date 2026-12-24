/** PATCH : modification d'un bureau d'étude (version attendue), ou { actif: false } pour le désactiver. */
import { platformDb } from '@/lib/db'
import { lieuxBureau } from '@/lib/terrain/lieux'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { bureauSchema } from '@/lib/terrain/vivier'
import { journal, ko, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const PATCH = withMatrix(withTenantErrors(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await pilote(), { id } = await ctx.params
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const version = Number(body?.version)
  if (!Number.isInteger(version)) return ko(400, 'Version attendue.')
  const { version: _v, actif, ...champs } = body ?? {}
  void _v
  const p = bureauSchema.partial().safeParse(champs)
  if (!p.success) return ko(400, p.error.issues.map(i => i.message).join(' · '))
  const data: Record<string, unknown> = { ...p.data }
  if (typeof actif === 'boolean') data.actif = actif
  if (p.data.zonesCodes !== undefined) Object.assign(data, lieuxBureau(p.data.zonesCodes))
  const r = await platformDb.terrainBureau.updateMany({ where: { tenantId: actor.tenantId, id, version }, data: { ...data, version: { increment: 1 } } })
  if (r.count !== 1) return ko(409, 'Bureau introuvable ou modifié entre-temps. Rechargez.')
  await journal(actor.tenantId, actor, 'TERRAIN_BUREAU', id, 'MODIFICATION', {}, data)
  return ok({ ok: true })
}))
