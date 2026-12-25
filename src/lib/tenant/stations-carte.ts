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
  return versCarte(await loadTenantStations(actor), actor.tenantId).filter(s => !reseauSeul || s.own)
}
/** Console : tout le référentiel commun, sans personnalisation d'enseigne. */
export const toutesLesStations = async (actor: SessionUser): Promise<StationCarte[]> => versCarte(await loadTenantStations(actor), null)

function versCarte(lignes: Awaited<ReturnType<typeof loadTenantStations>>, tenantId: string | null): StationCarte[] {
  return lignes.map(serializeStation).flatMap(s => {
    const gouvernorat = codeGouvStation(s)
    if (!gouvernorat) return []
    return [{
      id: s.id, code: s.code, name: s.name, brandSlug: s.brandSlug, brandName: s.brandName, brandColor: s.brandColor, own: tenantId !== null && s.brandId === tenantId, gouvernorat, delegation: s.delegationCode ?? null,
      axes: (s.roadLinks ?? []).filter(l => l.relation !== 'NEARBY').map(l => l.code),
      point: positionExploitable(s) ? [s.lng, s.lat] as Point : null, aRelever: positionApprochee(s), ouverte: compteDansLeReseau(s.status, stationFieldKnown(s, 'status')),
    }]
  })
}
