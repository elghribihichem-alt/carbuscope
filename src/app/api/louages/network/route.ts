import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { getSessionUser } from '@/lib/auth'
import { serializeStation } from '@/lib/serialize'
import { loadTenantStations } from '@/lib/tenant/stations'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const stations = (await loadTenantStations(actor)).map(serializeStation)
  const version = createHash('sha256').update(JSON.stringify([...stations].sort((a,b) => a.id.localeCompare(b.id)))).digest('hex')
  return NextResponse.json({ stations, loadedAt: new Date().toISOString(), version, restricted: actor.role !== 'SUPER_ADMIN' && actor.matrix?.stationScope.type !== 'ALL' }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}))
