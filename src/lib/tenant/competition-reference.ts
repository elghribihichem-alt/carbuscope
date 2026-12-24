import { createHash } from 'node:crypto'
import { loadTenantStations } from './stations'
import { loadDistricts } from './districts'
import { serializeStation } from '@/lib/serialize'
import { NETWORK_BRANDS, type CompetitionReference } from '@/lib/competition'
import type { SessionUser } from '@/lib/types'
import { TenantScopeError } from './prisma-scope'

export async function loadCompetitionReference(actor: SessionUser): Promise<CompetitionReference> {
  if (!actor.tenantId || !actor.brandSlug || !Object.hasOwn(NETWORK_BRANDS, actor.brandSlug)) throw new TenantScopeError('Connectez-vous à un espace enseigne pour comparer son réseau.')
  const [rows, { districts }] = await Promise.all([loadTenantStations(actor), loadDistricts(actor)])
  const stations = rows.map(serializeStation).filter(s => s.brandSlug && Object.hasOwn(NETWORK_BRANDS, s.brandSlug))
  const scope = actor.matrix?.stationScope.type
  return { stations, districts, ownBrand: actor.brandSlug, loadedAt: new Date().toISOString(),
    version: createHash('sha256').update(JSON.stringify({ stations: [...stations].sort((a, b) => a.id.localeCompare(b.id)), districts })).digest('hex'),
    restricted: actor.role !== 'SUPER_ADMIN' && scope !== 'ALL',
    scopeLabel: scope === 'OWN_NETWORK' ? 'Réseau propriétaire uniquement' : scope === 'GOVERNORATS' ? 'Gouvernorats autorisés par la Matrice' : 'Référentiel accessible dans votre espace',
  }
}
