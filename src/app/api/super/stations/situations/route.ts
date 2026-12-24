import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { withPlatformSession } from '@/lib/tenant/route-errors'
import { confirmerInput, confirmerSituations, listeInput, listerSituations, SituationError } from '@/lib/tenant/situations'
import { referentielTerritorial } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

/** Console : situations proposées par le calcul, à confirmer ou à corriger ; signalements des enseignes. */
export const GET = withPlatformSession(async (request: Request) => {
  const input = listeInput.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return NextResponse.json({ error: 'Filtres invalides.' }, { status: 400, headers })
  const [page, ref] = await Promise.all([listerSituations(platformDb, input.data), referentielTerritorial()])
  const nom = (code: string | null, secours: string) => (code && ref.parCode.get(code)?.nomDefaut) || secours
  return NextResponse.json({ ...page, stations: page.stations.map(s => ({ ...s, gouvernorat: nom(s.governorateCode, s.gouvernorat), delegation: nom(s.delegationCode, s.delegation) })) }, { headers })
})

export const PATCH = withPlatformSession(async (request: Request) => {
  const input = confirmerInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: input.error.issues[0]?.message ?? 'Décision invalide.' }, { status: 400, headers })
  try {
    return NextResponse.json(await confirmerSituations(platformDb, (await getSessionUser())!, input.data.decisions), { headers })
  } catch (error) {
    if (!(error instanceof SituationError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status, headers })
  }
})
