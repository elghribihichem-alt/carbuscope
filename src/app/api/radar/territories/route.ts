import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { serializeStation } from '@/lib/serialize'
import { loadTenantStations } from '@/lib/tenant/stations'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { cleGouvernorat } from '@/lib/territoire/gouvernorats'
import { cleGouvStation } from '@/lib/territoire/station'
import { couleurEnseigne } from "@/lib/enseigne-couleurs"

export const dynamic = 'force-dynamic'

// Radar permission, server-resolved tenant and scope; no caller-selected tenant.
export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const [rows, governorats, brands, { noms }] = await Promise.all([
    loadTenantStations(actor), db.governoratStat.findMany({ orderBy: { name: 'asc' } }), db.brand.findMany(), nomsEnseigne(actor.tenantId),
  ])
  const stations = rows.map(serializeStation)
  return NextResponse.json({
    stations,
    governorats: governorats.map(g => {
      const code = g.governorateCode ?? cleGouvernorat(g.name)
      return { ...g, governorateCode: code, nom: noms.get(code) ?? g.name, stations: stations.filter(station => cleGouvStation(station) === code).length }
    }),
    brands: brands.map(b => ({ id: b.id, slug: b.slug, name: b.name, color: couleurEnseigne(b.slug, b.color), isIndependents: b.isIndependents, stationCount: stations.filter(station => station.brandId === b.id).length })),
    loadedAt: new Date().toISOString(),
    restricted: actor.role !== 'SUPER_ADMIN' && actor.matrix?.stationScope.type !== 'ALL',
  }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}))
