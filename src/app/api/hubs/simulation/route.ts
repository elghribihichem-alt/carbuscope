import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { hubSimulationInput } from '@/lib/hub-simulation'
import { HubSimulationUnavailable, HubPlacementError, hubSimulationOptions, simulateHub } from '@/lib/tenant/hub-simulation'
import { HubRoadReferenceUnavailable } from '@/lib/tenant/hub-road-reference'
import { allows } from '@/lib/tenant/matrix-policy'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(withTenantErrors(async (request: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const query = new URL(request.url).searchParams
  const snapshot = query.get('snapshot')
  if (snapshot !== null && !allows(actor.matrix, 'hubs', 'export')) {
    return NextResponse.json({ error: 'Droit d’export Mobility Hubs requis.' }, { status: 403 })
  }
  try {
    if (!query.size) {
      const { territories, dataset, rivalsAvailable, canExport } = await hubSimulationOptions(actor)
      return NextResponse.json({ territories, dataset, rivalsAvailable, canExport })
    }
    const integer = (key: string) => /^\d+$/.test(query.get(key) ?? '') ? Number(query.get(key)) : NaN
    const rawPlacement = query.get('points')
    let placement: unknown
    if (rawPlacement !== null) {
      try { placement = JSON.parse(rawPlacement) } catch { placement = null }
    }
    const parsed = hubSimulationInput.safeParse({ placement, level: query.get('level'), territory: query.get('territory'), radius: integer('radius'), own: integer('own'), rivals: integer('rivals') })
    if (!parsed.success || snapshot !== null && !/^[a-f0-9]{64}$/.test(snapshot)) {
      return NextResponse.json({ error: 'Choisissez un territoire, un rayon proposé et des seuils valides, dont au moins un supérieur à zéro.' }, { status: 400 })
    }
    const result = await simulateHub(actor, parsed.data)
    if (snapshot !== null && snapshot !== result.snapshot) {
      return NextResponse.json({ error: 'Le référentiel ou votre périmètre a changé. Relancez la simulation avant d’exporter.' }, { status: 409 })
    }
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof HubPlacementError) return NextResponse.json({ error: error.message }, { status: 422 })
    if (error instanceof HubSimulationUnavailable || error instanceof HubRoadReferenceUnavailable) return NextResponse.json({ error: error.message }, { status: 503 })
    throw error
  }
}))
