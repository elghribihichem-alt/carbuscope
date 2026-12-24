import { z } from 'zod'
import type { ShadowObservation, ShadowSite, ShadowWorkspace } from './contracts'

export const POINTS_REPORT_TITLE = 'Rapport des points de vente parallèles'
export const POINTS_REPORT_METHOD = 'La période porte sur la date des relevés. Le dernier constat validé dans la période détermine l’activité retenue. Un signalement plus récent en cours de contrôle apparaît dans le suivi.'
export const POINTS_REPORT_AUTHORIZATION = 'La validation porte sur le constat de terrain. Le statut d’autorisation du point reste à établir.'

const optionalDay = z.union([z.literal(''), z.iso.date()])
export const shadowPointsFilters = z.object({
  from: optionalDay,
  to: optionalDay,
  governorate: z.string().trim().min(1).max(80),
}).refine(({ from, to }) => !from || !to || from <= to, { message: 'La date de début doit précéder ou égaler la date de fin.' })

export type ShadowPointsFilters = z.infer<typeof shadowPointsFilters>
export const DEFAULT_POINTS_FILTERS: ShadowPointsFilters = { from: '', to: '', governorate: 'ALL' }

const dayInTunisia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' })
const dateInTunisia = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })
export const reportObservationDate = (value: string) => dateInTunisia.format(new Date(value))
const displayDay = (value: string) => value.split('-').reverse().join('/')

export function shadowReportPeriod({ from, to }: ShadowPointsFilters): string {
  if (from && to) return `Du ${displayDay(from)} au ${displayDay(to)}`
  if (from) return `Depuis le ${displayDay(from)}`
  if (to) return `Jusqu’au ${displayDay(to)}`
  return 'Toutes les dates'
}

export const POINT_STATE_LABELS = {
  ACTIVE: 'Activité observée et validée',
  FOLLOW_UP: 'À vérifier ou à confirmer',
  CLOSED: 'Cessation observée',
  NOT_FOUND: 'Point non retrouvé',
} as const

const SOURCE_LABELS = { FIELD: 'Passage terrain', DOCUMENT: 'Document', INTERVIEW: 'Entretien' }
const IN_REVIEW = new Set(['SUBMITTED', 'VERIFIED', 'CHANGES_REQUESTED'])
type PointState = keyof typeof POINT_STATE_LABELS
type ReportObservation = Pick<ShadowObservation, 'status'> & { observedAt: string }

export type ShadowPointReportRow = {
  id: string
  code: string
  label: string
  address: string
  territory: string
  coordinates: string
  state: PointState
  observation: ReportObservation
  source: string
  products: ShadowObservation['values']['products'][number]['product'][]
  followUp: ReportObservation | null
}

function compareObservations(a: ShadowObservation, b: ShadowObservation): number {
  return Date.parse(a.values.observedAt) - Date.parse(b.values.observedAt)
    || Date.parse(a.receivedAt) - Date.parse(b.receivedAt)
    || a.id.localeCompare(b.id)
}

function pointState(validated: ShadowObservation | undefined): PointState {
  const activity = validated?.values.activity
  return activity && activity !== 'UNKNOWN' ? activity : 'FOLLOW_UP'
}

function territoryOf(site: ShadowSite): string {
  const areas = [...site.location.governorates, ...site.location.delegations]
  return [...new Set(areas.map(area => area.name))].join(' / ') || 'Territoire non renseigné'
}

export function buildShadowPointsReport(workspace: Pick<ShadowWorkspace, 'sites' | 'observations' | 'tenantName'>, filters: ShadowPointsFilters) {
  const { from, to, governorate } = filters
  const latestBySite = new Map<string, { validated?: ShadowObservation; pending?: ShadowObservation }>()
  for (const observation of workspace.observations) {
    const key = observation.status === 'VALIDATED' ? 'validated' : 'pending'
    if (key === 'pending' && !IN_REVIEW.has(observation.status)) continue
    if (from || to) {
      const day = dayInTunisia.format(new Date(observation.values.observedAt))
      if ((from && day < from) || (to && day > to)) continue
    }
    const latest = latestBySite.get(observation.siteId) ?? {}
    const previous = latest[key]
    if (!previous || compareObservations(observation, previous) > 0) latest[key] = observation
    latestBySite.set(observation.siteId, latest)
  }

  const rows: ShadowPointReportRow[] = []
  const counts = { active: 0, followUp: 0, inactive: 0 }
  let governorateLabel = governorate === 'ALL' ? 'Tous les gouvernorats' : governorate
  for (const site of workspace.sites) {
    if (governorate !== 'ALL') {
      const area = site.location.governorates.find(item => item.code === governorate)
      if (!area) continue
      governorateLabel = area.name
    }
    const { validated, pending } = latestBySite.get(site.id) ?? {}
    const observation = validated ?? pending
    if (!observation) continue

    const state = pointState(validated)
    const followUp = validated && pending && compareObservations(pending, validated) > 0 ? pending : null
    counts[state === 'ACTIVE' ? 'active' : state === 'FOLLOW_UP' ? 'followUp' : 'inactive']++
    rows.push({
      id: site.id, code: site.code, label: site.label, address: site.address,
      territory: territoryOf(site), coordinates: `${site.lat.toFixed(6)}, ${site.lng.toFixed(6)}`,
      state, observation: { status: observation.status, observedAt: observation.values.observedAt },
      source: `${SOURCE_LABELS[observation.values.sourceKind]} · ${observation.values.sourceReference}`,
      products: observation.values.products.map(product => product.product),
      followUp: followUp && { status: followUp.status, observedAt: followUp.values.observedAt },
    })
  }

  const order: Record<PointState, number> = { ACTIVE: 0, FOLLOW_UP: 1, CLOSED: 2, NOT_FOUND: 2 }
  rows.sort((a, b) => order[a.state] - order[b.state]
    || Date.parse(b.observation.observedAt) - Date.parse(a.observation.observedAt)
    || a.code.localeCompare(b.code, 'fr'))
  return { tenantName: workspace.tenantName, governorateLabel, filters, rows, counts }
}

export type ShadowPointsReport = ReturnType<typeof buildShadowPointsReport>
