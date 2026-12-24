import { NextResponse } from 'next/server'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { administrativePopulation } from '@/lib/administrative-reference'

export const dynamic = 'force-dynamic'
/** Population 2024 par gouvernorat et délégation (référentiel administratif actif). Lecture seule, sans donnée de tenant. */
export const GET = withMatrix(async () => NextResponse.json(await administrativePopulation(), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } }))
