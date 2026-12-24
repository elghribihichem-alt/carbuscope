import type { SessionUser } from '../types'
import type { ChecklistState, ChecklistStatut } from './faisabilite'

type DraftActor = Pick<SessionUser, 'id' | 'tenantId' | 'role'>

export function radarDraftKey(actor: DraftActor | null, brandSlug: string, kind: 'feasibility' | 'franchise-kit', reference = ''): string | null {
  if (!actor?.id) return null
  const tenant = actor.role === 'SUPER_ADMIN' ? `platform/${brandSlug}` : actor.tenantId
  if (!tenant) return null
  return `black-baril-radar-v2-${encodeURIComponent(JSON.stringify([tenant, actor.id, kind, reference]))}`
}

const checklistStatuses = new Set<ChecklistStatut>(['A_VERIFIER', 'CONFORME', 'VIGILANCE', 'BLOQUANT'])

export function readChecklist(value: unknown): ChecklistState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([, entry]) =>
    entry && typeof entry === 'object' && checklistStatuses.has(entry.statut) && typeof entry.note === 'string',
  ))
}

export function readFranchiseProgress(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([, prepared]) => typeof prepared === 'boolean'))
}
