import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { espaceZones } from '@/lib/tenant/zones-sans-station'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceZones(await getSessionUser()), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })))
