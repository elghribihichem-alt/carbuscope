import type { SessionUser } from './types'
import {allows} from './tenant/matrix-policy'

type StationActor = Pick<SessionUser, 'role' | 'brandSlug' | 'tenantId'> & Pick<SessionUser,'matrix'> | null | undefined

// Roles that can customize their tenant copy, independently of the station’s business brand.
export const STATION_WRITE_ROLES = ['ADMIN', 'NETWORK', 'DG'] as const

export function canManageStation(actor: StationActor, stationBrand: string | null, action:'create'|'update'='update'): boolean {
  if (!actor) return false
  if (actor.role === 'SUPER_ADMIN') return true
  if(actor.matrix)return allows(actor.matrix,'stations',action)
  return Boolean(actor.tenantId && STATION_WRITE_ROLES.some(role => role === actor.role))
}

export function canReadStationHistory(actor: StationActor, stationBrand: string | null): boolean {
  return Boolean(actor && (actor.role === 'SUPER_ADMIN' || actor.tenantId))
}
