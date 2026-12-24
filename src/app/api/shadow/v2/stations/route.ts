import { shadowRoute } from '@/lib/shadow-v2/route'
import { platformDb } from '@/lib/db'
import { requireMatrix } from '@/lib/tenant/matrix'
import { loadTenantStations } from '@/lib/tenant/stations'
import { serializeStation } from '@/lib/serialize'
import { codeGouvStation, nomDelegStation, nomGouvStation } from '@/lib/territoire/station'
import type { ShadowStationNetwork } from '@/lib/shadow-v2/contracts'
import { loadRoadReferences } from '@/lib/tenant/road-references'

export const dynamic = 'force-dynamic'

export const GET = shadowRoute(async (_request, actor): Promise<ShadowStationNetwork> => {
  await requireMatrix(actor.user, 'stations')
  // Apply the inspected tenant's catalogue overrides for platform administrators too.
  const catalogueActor = actor.user.role === 'SUPER_ADMIN'
    ? { ...actor.user, tenantId: actor.tenantId, role: 'VIEWER', matrix: null }
    : actor.user
  const [rows, brand, roads] = await Promise.all([
    loadTenantStations(catalogueActor),
    platformDb.brand.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { slug: true } }),
    loadRoadReferences(catalogueActor),
  ])
  const located = rows.filter(row => Number.isFinite(row.lat) && Number.isFinite(row.lng)
    && row.lat >= 29 && row.lat <= 38 && row.lng >= 7 && row.lng <= 12.5)
  return {
    stations: located.map(serializeStation).map(row => ({ id: row.id, code: row.code, name: row.name,
      brandSlug: row.brandSlug, brandName: row.brandName,
      governorateCode: codeGouvStation(row), gouvernorat: nomGouvStation(row), delegation: nomDelegStation(row), address: row.address,
      lat: row.lat, lng: row.lng, status: row.status, roadLinks: row.roadLinks, territoryCheck: row.territoryCheck,
    })),
    ownBrandSlug: brand.slug,
    omittedPositions: rows.length - located.length,
    roadReferences: roads.references,
  }
})
