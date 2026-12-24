import { administrativeBoundaries, administrativePopulation } from '@/lib/administrative-reference'
import { lieuNonFiable } from '@/lib/proximite-stations'
import { serializeStation } from '@/lib/serialize'
import { stationFieldKnown } from '@/lib/station-source'
import { compteDansLeReseau } from '@/lib/statut-station'
import { CODES_GOUVERNORATS } from '@/lib/territoire/gouvernorats'
import { dansTerritoire } from '@/lib/territoire/perimetre'
import type { SessionUser } from '@/lib/types'
import { zonesSansStation, type EspaceZones, type Presence } from '@/lib/zones-sans-station'
import { requireMatrix } from './matrix'
import { allows, codesPerimetre, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { loadTenantStations } from './stations'
import { stationsPourCarte } from './stations-carte'

export async function espaceZones(actor: SessionUser | null): Promise<EspaceZones> {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour utiliser Opportunity Radar.')
  await requireMatrix(actor, 'radar')
  const scope = actor.matrix?.stationScope, territoire = scope ? territoirePerimetre(scope) : null
  const empechement = !allows(actor.matrix, 'stations') ? 'STATIONS' : scope?.type === 'OWN_NETWORK' || scope?.reseauSeul ? 'RESEAU_SEUL' : null
  const socle = {
    enseigne: actor.brandName ?? 'Enseigne', gouvernorats: territoire ? codesPerimetre(scope!) : [...CODES_GOUVERNORATS], empechement, limite: !!territoire,
    exporter: allows(actor.matrix, 'radar', 'export'), concurrence: allows(actor.matrix, 'competition'),
  } satisfies Partial<EspaceZones>
  if (empechement) return { ...socle, zones: [], delegations: 0, stations: [], aSituer: 0 }
  const [{ collection }, { populations }, rows, stations] = await Promise.all([administrativeBoundaries('delegation'), administrativePopulation(), loadTenantStations(actor), stationsPourCarte({ ...actor, tenantId: actor.tenantId })])
  const delegations = collection.features.flatMap(f => {
    const { code, parentCode } = f.properties
    return parentCode && (!territoire || dansTerritoire(territoire, parentCode, code)) ? [{ code, gouvernorat: parentCode, population: populations[code] ?? null, contour: f.geometry }] : []
  })
  const presences = rows.map(serializeStation).map((s): Presence => ({ delegation: s.delegationCode ?? null, fiable: !lieuNonFiable(s), ouverte: compteDansLeReseau(s.status, stationFieldKnown(s, 'status')), fermee: s.status === 'CLOSED', enseigne: s.brandName, nom: s.name }))
  return { ...socle, delegations: delegations.length, stations, aSituer: presences.filter(p => p.ouverte && !p.delegation).length, zones: zonesSansStation(delegations, presences, stations) }
}
