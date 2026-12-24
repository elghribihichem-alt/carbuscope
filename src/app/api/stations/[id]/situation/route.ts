import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { signalerInput, signalerSituation, SituationError } from '@/lib/tenant/situations'
import { loadTenantStations } from '@/lib/tenant/stations'

export const dynamic = 'force-dynamic'

/** Une enseigne signale une situation inexacte. Le référentiel commun ne change qu'après décision de la plateforme. */
export const POST = withMatrix(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await getSessionUser(), { id } = await ctx.params
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') return NextResponse.json({ error: 'Session enseigne requise.' }, { status: 403 })
  if (!(await loadTenantStations(actor)).some(s => s.id === id)) return NextResponse.json({ error: 'Station introuvable.' }, { status: 404 })
  const input = signalerInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: 'Choisissez la situation constatée (note de 300 caractères au plus).' }, { status: 400 })
  try {
    await signalerSituation(platformDb, { ...actor, tenantId: actor.tenantId }, id, input.data)
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    if (!(error instanceof SituationError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
})
