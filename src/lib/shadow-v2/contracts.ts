import { z } from 'zod'
import type { StationDTO } from '../types'

export const SHADOW_TYPES = [
  ['BIDONS', 'Bidons bord de route'], ['KIOSQUE', 'Kiosque'], ['GARAGE', 'Garage'],
  ['EPICERIE', 'Épicerie'], ['CAMION_CITERNE', 'Camion-citerne'], ['AUTRE', 'Autre'],
] as const
export const PRODUCT_LABELS = { ESSENCE: 'Essence', GAZOLE: 'Gazole', GPL: 'GPL', UNKNOWN: 'Produit à préciser' } as const
export const STATUS_LABELS = {
  DRAFT: 'Brouillon', SUBMITTED: 'À vérifier', VERIFIED: 'À valider', CHANGES_REQUESTED: 'Complément demandé',
  VALIDATED: 'Validée', REJECTED: 'Rejetée',
} as const
export type ObservationStatus = keyof typeof STATUS_LABELS
export const ACTIVITY_LABELS = { ACTIVE: 'Activité observée', NOT_FOUND: 'Point non retrouvé', CLOSED: 'Cessation observée', UNKNOWN: 'Activité à confirmer' } as const

export const siteInput = z.object({
  requestId: z.string().uuid(),
  label: z.string().trim().min(3).max(140),
  type: z.enum(['BIDONS', 'KIOSQUE', 'GARAGE', 'EPICERIE', 'CAMION_CITERNE', 'AUTRE']),
  address: z.string().trim().max(300),
  lat: z.number().finite().min(29).max(38),
  lng: z.number().finite().min(7).max(12.5),
  positionAccuracyM: z.number().finite().min(0).max(100000).nullable().default(null),
  positionCapturedAt: z.iso.datetime().nullable().default(null),
}).strict()
export const siteUpdate = z.object({ version: z.number().int().min(0), values: siteInput.omit({ requestId: true }) }).strict()

const productInput = z.object({
  product: z.enum(['ESSENCE', 'GAZOLE', 'GPL', 'UNKNOWN']),
  priceMillimes: z.number().int().min(0).max(10000).nullable(),
  volumeMin: z.number().min(0).max(1000000).nullable(),
  volumeMax: z.number().min(0).max(1000000).nullable(),
  method: z.enum(['UNKNOWN', 'OBSERVED', 'ESTIMATED']),
}).strict().superRefine((value, context) => {
  if ((value.volumeMin === null) !== (value.volumeMax === null)) context.addIssue({ code: 'custom', message: 'Renseignez les deux bornes du volume.' })
  if (value.volumeMin !== null && value.volumeMax !== null && value.volumeMin > value.volumeMax) context.addIssue({ code: 'custom', message: 'La borne basse dépasse la borne haute.' })
  if (value.method === 'UNKNOWN' && (value.volumeMin !== null || value.volumeMax !== null)) context.addIssue({ code: 'custom', message: 'Précisez la méthode du volume renseigné.' })
  if (value.method !== 'UNKNOWN' && value.volumeMin === null) context.addIssue({ code: 'custom', message: 'Renseignez le volume ou choisissez Non renseigné.' })
})
export const observationInput = z.object({
  observedAt: z.iso.datetime(),
  activity: z.enum(['ACTIVE', 'NOT_FOUND', 'CLOSED', 'UNKNOWN']),
  sourceKind: z.enum(['FIELD', 'DOCUMENT', 'INTERVIEW']),
  sourceReference: z.string().trim().min(3).max(300),
  confidence: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  products: z.array(productInput).max(4),
  notes: z.string().trim().max(300),
}).strict().superRefine((value, context) => {
  if (new Set(value.products.map(product => product.product)).size !== value.products.length) context.addIssue({ code: 'custom', message: 'Un seul relevé par produit dans une observation.' })
  if (new Date(value.observedAt).getTime() > Date.now() + 300000) context.addIssue({ code: 'custom', message: 'La date d’observation est dans le futur.' })
})
export const observationCreate = z.object({ requestId: z.string().uuid(), siteId: z.string().uuid(), values: observationInput }).strict()
export const observationUpdate = z.object({ version: z.number().int().positive(), values: observationInput }).strict()
export const observationAction = z.object({
  version: z.number().int().positive(),
  action: z.enum(['SUBMIT', 'VERIFY', 'VALIDATE', 'RETURN', 'REJECT']),
  reason: z.string().trim().max(300).default(''),
}).strict().superRefine((value, context) => {
  if (['RETURN', 'REJECT'].includes(value.action) && value.reason.length < 3) context.addIssue({ code: 'custom', message: 'Un motif de trois caractères minimum est requis.' })
})
export type SiteInput = z.infer<typeof siteInput>
export type ObservationValues = z.infer<typeof observationInput>
export type ObservationAction = z.infer<typeof observationAction>
export type ShadowSite = {
  id: string; code: string; label: string; type: SiteInput['type']; address: string; lat: number; lng: number; version: number
  shared: boolean; createdAt: string; location: { status: string; datasetVersion: string | null; positionAccuracyM: number | null; positionCapturedAt: string | null; governorates: { code: string; name: string }[]; delegations: { code: string; name: string }[] }
}
export type ShadowObservation = {
  id: string; siteId: string; status: ObservationStatus; version: number; values: ObservationValues
  authorId: string; authorName: string; verifiedBy: string | null; validatedBy: string | null
  receivedAt: string; updatedAt: string; submittedAt: string | null; verifiedAt: string | null; validatedAt: string | null
}
export type ShadowEvent = { id: string; observationId: string | null; actorName: string; action: string; reason: string; createdAt: string }
export type ShadowWorkspace = { sites: ShadowSite[]; observations: ShadowObservation[]; permissions: { create: boolean; update: boolean; manage: boolean; export: boolean }; tenantName: string; publicationByObservation?: Record<string, { state: "SUBMITTED" | "PUBLISHED" | "DECLINED" | "WITHDRAWN"; reason: string }> }
export type ShadowStation = Pick<StationDTO, 'id' | 'code' | 'name' | 'brandSlug' | 'brandName' | 'gouvernorat' | 'delegation' | 'address' | 'lat' | 'lng' | 'status' | 'roadLinks' | 'territoryCheck'> & { governorateCode: string | null }
export type ShadowStationNetwork = { stations: ShadowStation[]; ownBrandSlug: string; omittedPositions: number; roadReferences: string[] }

export function nextObservationStatus(status: ObservationStatus, action: ObservationAction['action']): ObservationStatus | null {
  if (action === 'SUBMIT' && ['DRAFT', 'CHANGES_REQUESTED'].includes(status)) return 'SUBMITTED'
  if (action === 'VERIFY' && status === 'SUBMITTED') return 'VERIFIED'
  if (action === 'VALIDATE' && status === 'VERIFIED') return 'VALIDATED'
  if (action === 'RETURN' && ['SUBMITTED', 'VERIFIED'].includes(status)) return 'CHANGES_REQUESTED'
  if (action === 'REJECT' && ['SUBMITTED', 'VERIFIED'].includes(status)) return 'REJECTED'
  return null
}
