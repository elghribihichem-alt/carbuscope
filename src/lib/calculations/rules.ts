import type { SessionUser } from '@/lib/types'
import { allows, territoirePerimetre, type MatrixAction } from '@/lib/tenant/matrix-policy'
import { codeGouvernorat } from '@/lib/territoire/gouvernorats'
import { dansTerritoire } from '@/lib/territoire/perimetre'
import { scenarioScopeSchema, type ScenarioDocument, type ScenarioScope, type ScenarioState } from './contract'

export class CalculationContractError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = 'CalculationContractError' }
}
export type ScenarioAction = 'READ' | 'CREATE' | 'UPDATE' | 'CALCULATE' | 'FINALIZE' | 'ARCHIVE' | 'RESTORE' | 'REVISE' | 'DUPLICATE' | 'EXPORT'
const actionPermission: Record<ScenarioAction, MatrixAction> = { READ: 'read', CREATE: 'create', UPDATE: 'update', CALCULATE: 'update', FINALIZE: 'manage', ARCHIVE: 'delete', RESTORE: 'update', REVISE: 'create', DUPLICATE: 'create', EXPORT: 'export' }

/** The trusted scope is produced from authorized entities by the future repository. */
export function scopeAllowed(actor: SessionUser, raw: ScenarioScope): boolean {
  const scope = scenarioScopeSchema.parse(raw), access = actor.matrix?.stationScope
  if (!access) return false
  if (access.type === 'ALL') return true
  if (scope.coverage !== 'GOVERNORATES') return false
  if (access.type === 'OWN_NETWORK') return scope.exclusivelyOwnNetwork
  // Par code, gouvernorats entiers. Une délégation isolée n'ouvre que les études des stations de cette délégation.
  const territoire = territoirePerimetre(access)!
  return (!access.reseauSeul || scope.exclusivelyOwnNetwork) && scope.governorates.every(g => dansTerritoire(territoire, codeGouvernorat(g), scope.governorates.length === 1 ? scope.delegationCode : null))
}

export function requireScenarioAccess(actor: SessionUser, action: ScenarioAction, resource: {tenantId: string; scope: ScenarioScope}): void {
  // Platform maintenance must have its own explicit path; never impersonate a tenant.
  if (!actor.tenantId || actor.role === 'SUPER_ADMIN' || actor.tenantId !== resource.tenantId || actor.matrix?.tenantId !== resource.tenantId || !allows(actor.matrix, 'calculations', actionPermission[action]) || !scopeAllowed(actor, resource.scope)) {
    throw new CalculationContractError('FORBIDDEN', 'Scénario inaccessible ou action non autorisée par votre Matrice.')
  }
}

export function requireExpectedVersion(current: number, expected: number): void {
  if (!Number.isSafeInteger(current) || current < 1 || !Number.isSafeInteger(expected) || expected !== current) throw new CalculationContractError('VERSION_CONFLICT', 'Le scénario a changé. Actualisez avant de reprendre.')
}

/** This is a transition policy, not a database mutation or an idempotency store. */
export function nextScenarioState(state: ScenarioState, archivedFrom: 'DRAFT' | 'FINAL' | null, action: 'UPDATE' | 'CALCULATE' | 'FINALIZE' | 'ARCHIVE' | 'RESTORE' | 'REVISE' | 'DUPLICATE'): {state: ScenarioState; archivedFrom: 'DRAFT' | 'FINAL' | null; createsDocument: boolean} {
  if ((state === 'ARCHIVED') !== (archivedFrom !== null)) throw new CalculationContractError('INVALID_STATE', 'État d’archive incohérent.')
  if (action === 'DUPLICATE' || action === 'REVISE' && (state === 'FINAL' || state === 'ARCHIVED')) return { state: 'DRAFT', archivedFrom: null, createsDocument: true }
  if ((action === 'UPDATE' || action === 'CALCULATE') && state === 'DRAFT') return { state, archivedFrom: null, createsDocument: false }
  if (action === 'FINALIZE' && state === 'DRAFT') return { state: 'FINAL', archivedFrom: null, createsDocument: false }
  if (action === 'ARCHIVE' && state !== 'ARCHIVED') return { state: 'ARCHIVED', archivedFrom: state, createsDocument: false }
  if (action === 'RESTORE' && state === 'ARCHIVED' && archivedFrom) return { state: archivedFrom, archivedFrom: null, createsDocument: false }
  throw new CalculationContractError('INVALID_TRANSITION', 'Cette action est incompatible avec le statut du scénario.')
}

export function requireEditable(doc: Pick<ScenarioDocument, 'state'>): void {
  if (doc.state !== 'DRAFT') throw new CalculationContractError('FROZEN', 'Créez une nouvelle révision pour modifier cette version.')
}
