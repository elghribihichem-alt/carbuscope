/** PATCH { actif: false } : désactive un lien d'inscription (les personnes déjà inscrites restent au vivier). */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { journal, ko, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const PATCH = withMatrix(withTenantErrors(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await pilote(), { id } = await ctx.params
  const b = await req.json().catch(() => null) as { actif?: unknown } | null
  if (b?.actif !== false) return ko(400, 'Seule la désactivation est possible : créez un nouveau lien au besoin.')
  const r = await platformDb.terrainLienInscription.updateMany({ where: { tenantId: actor.tenantId, id, actif: true }, data: { actif: false } })
  if (!r.count) return ko(404, 'Lien introuvable ou déjà désactivé.')
  await journal(actor.tenantId, actor, 'TERRAIN_LIEN', id, 'DESACTIVATION', {}, {})
  return ok({ ok: true })
}))
