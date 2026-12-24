import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { espaceGares } from '@/lib/tenant/gares-louages'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceGares(await getSessionUser()), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })))
