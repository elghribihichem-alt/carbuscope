import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { withPlatformSession } from '@/lib/tenant/route-errors'
import { StationEcarteeError, changerEcart, ecarterInput, listerStationsEcartees, reintegrerInput } from '@/lib/tenant/stations-ecartees'
import { referentielTerritorial } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

/** Console : stations écartées du référentiel, avec les noms de lieux par défaut. */
export const GET = withPlatformSession(async () => {
  const [stations, ref] = await Promise.all([listerStationsEcartees(platformDb), referentielTerritorial()])
  const nom = (code: string | null, secours: string) => (code && ref.parCode.get(code)?.nomDefaut) || secours
  return NextResponse.json({ stations: stations.map(s => ({ ...s, gouvernorat: nom(s.governorateCode, s.gouvernorat), delegation: nom(s.delegationCode, s.delegation) })) }, { headers })
})

async function changer(code: string, motif: string | null) {
  const actor = (await getSessionUser())!
  try {
    await changerEcart(platformDb, actor, code, motif)
    return NextResponse.json({ ok: true }, { headers })
  } catch (error) {
    if (!(error instanceof StationEcarteeError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
}

export const POST = withPlatformSession(async (request: Request) => {
  const input = ecarterInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: 'Indiquez le code de la station et un motif d’au moins 5 caractères.' }, { status: 400, headers })
  return changer(input.data.code, input.data.motif)
})

export const DELETE = withPlatformSession(async (request: Request) => {
  const input = reintegrerInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: 'Station non reconnue.' }, { status: 400, headers })
  return changer(input.data.code, null)
})
