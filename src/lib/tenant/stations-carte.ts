import { positionApprochee, positionExploitable } from '@/lib/proximite-stations'
import { serializeStation } from '@/lib/serialize'
import { stationFieldKnown } from '@/lib/station-source'
import type { Point, StationCarte } from '@/lib/stations-carte'
import { compteDansLeReseau } from '@/lib/statut-station'
import { codeGouvStation } from '@/lib/territoire/station'
import type { SessionUser } from '@/lib/types'
import { allows } from './matrix-policy'
import { loadTenantStations } from './stations'

/** Stations visibles par l'utilisateur ; vide s'il n'a pas le droit de consulter Mes stations. */
export async function stationsPourCarte(actor: SessionUser & { tenantId: string }): Promise<StationCarte[]> {
  if (!allows(actor.matrix, 'stations')) return []
  const reseauSeul = actor.matrix?.stationScope.type === 'OWN_NETWORK'
  return (await loadTenantStations(actor)).map(serializeStation).flatMap(s => {
    const gouvernorat = codeGouvStation(s)
    if (!gouvernorat || (reseauSeul && s.brandId !== actor.tenantId)) return []
    return [{
      id: s.id, code: s.code, name: s.name, brandSlug: s.brandSlug, brandName: s.brandName, brandColor: s.brandColor, own: s.brandId === actor.tenantId, gouvernorat,
      axes: (s.roadLinks ?? []).filter(l => l.relation !== 'NEARBY').map(l => l.code),
      point: positionExploitable(s) ? [s.lng, s.lat] as Point : null, aRelever: positionApprochee(s), ouverte: compteDansLeReseau(s.status, stationFieldKnown(s, 'status')),
    }]
  })
}
