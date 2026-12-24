/** POST : nouveau bureau d'étude partenaire (son espace /partenaire viendra au lot 7). La liste est servie avec le vivier. */
import { platformDb } from '@/lib/db'
import { lieuxBureau } from '@/lib/terrain/lieux'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { bureauSchema } from '@/lib/terrain/vivier'
import { journal, ko, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await pilote()
  const p = bureauSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return ko(400, p.error.issues.map(i => i.message).join(' · '))
  const b = await platformDb.terrainBureau.create({ data: { tenantId: actor.tenantId, ...p.data, ...lieuxBureau(p.data.zonesCodes), contactEmail: p.data.contactEmail ?? null, contactTel: p.data.contactTel ?? null, notes: p.data.notes ?? null, createdBy: actor.id } })
  await journal(actor.tenantId, actor, 'TERRAIN_BUREAU', b.id, 'CREATION', {}, { nom: b.nom })
  return ok({ bureau: b }, 201)
}))
