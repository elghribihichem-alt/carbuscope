import { z } from 'zod'

export const CALCULATION_CONTRACT = 'CALC-SCENARIO-1' as const
export const CALCULATION_TOOLS = ['TRAFFIC', 'ACTIVITY', 'STATION_ECONOMY', 'HUB_ECONOMY', 'TARGET', 'SENSITIVITY', 'COMPARISON', 'PORTFOLIO'] as const
const text = (max: number) => z.string().trim().max(max)
export const identifier = z.string().min(1).max(150)
export const parameterKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/).refine(s => !['constructor', 'prototype', '__proto__'].includes(s), 'Clé de paramètre réservée.')
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const date = new Date(`${s}T12:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s
}, 'Date invalide.')
export const instantSchema = z.string().datetime({ offset: true })
export const unitSchema = z.enum(['count', 'vehicles', 'passages_per_day', 'stops_per_day', 'purchases_per_day', 'services_per_day', 'litres', 'litres_per_day', 'TND', 'TND_per_litre', 'TND_per_month', 'TND_per_year', 'ratio', 'km', 'days', 'years', 'text', 'boolean'])
export const quantitySchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('KNOWN'), value: z.union([z.number().finite(), z.string().max(500), z.boolean()]), unit: unitSchema }).strict(),
  z.object({ state: z.literal('UNKNOWN'), value: z.null(), unit: unitSchema, reason: text(500).min(1) }).strict(),
  z.object({ state: z.literal('NOT_APPLICABLE'), value: z.null(), unit: unitSchema, reason: text(500).min(1) }).strict(),
]).superRefine((v, ctx) => {
  if (v.state !== 'KNOWN') return
  const type = v.unit === 'text' ? 'string' : v.unit === 'boolean' ? 'boolean' : 'number'
  if (typeof v.value !== type) ctx.addIssue({ code: 'custom', message: 'Valeur incompatible avec son unité.' })
})
export type Quantity = z.infer<typeof quantitySchema>
const periodSchema = z.object({ start: daySchema, end: daySchema }).strict().refine(v => v.start <= v.end, 'La fin précède le début.')
const areaSchema = z.object({ id: identifier, label: text(120).min(1) }).strict()
export const contextSchema = z.object({
  country: z.literal('TN'), timezone: z.literal('Africa/Tunis'),
  governorates: z.array(areaSchema).max(24), delegations: z.array(areaSchema).max(300),
  district: z.object({ id: identifier, label: text(120).min(1), revision: identifier }).strict().nullable(),
  target: z.object({ kind: z.enum(['STATION', 'HUB', 'SITE', 'TERRITORY', 'PORTFOLIO']), id: identifier }).strict().nullable(),
  period: periodSchema.nullable(), asOf: daySchema.nullable(),
  timeBasis: z.enum(['CALENDAR', 'OPERATING_DAYS', 'AVERAGE_DAY']).nullable(),
}).strict().superRefine((v, ctx) => {
  for (const items of [v.governorates, v.delegations]) if (new Set(items.map(x => x.id)).size !== items.length) ctx.addIssue({ code: 'custom', message: 'Territoire répété.' })
})
export const methodReferenceSchema = z.object({ id: identifier, version: identifier }).strict()
export const hypothesisSchema = z.object({
  key: parameterKey, quantity: quantitySchema, justification: text(500),
  overridesReferenceId: identifier.nullable(), proposedBySoftware: z.boolean(),
}).strict()
export const scenarioInputSchema = z.object({
  tool: z.enum(CALCULATION_TOOLS), title: text(180), question: text(1000),
  context: contextSchema, method: methodReferenceSchema.nullable(),
  referenceIds: z.array(identifier).max(200), hypotheses: z.array(hypothesisSchema).max(100),
}).strict().superRefine((v, ctx) => {
  if (new Set(v.referenceIds).size !== v.referenceIds.length) ctx.addIssue({ code: 'custom', message: 'Référence sélectionnée plusieurs fois.' })
  if (new Set(v.hypotheses.map(x => x.key)).size !== v.hypotheses.length) ctx.addIssue({ code: 'custom', message: 'Hypothèse répétée.' })
}).transform(input => ({ ...input,
  referenceIds: [...input.referenceIds].sort(), hypotheses: [...input.hypotheses].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  context: { ...input.context, governorates: [...input.context.governorates].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0), delegations: [...input.context.delegations].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0) },
}))
export type ScenarioInput = z.infer<typeof scenarioInputSchema>

// Resolved by an authorized server repository, never copied from request values.
export const referenceSchema = z.object({
  id: identifier, key: parameterKey, revision: identifier.nullable(), quantity: quantitySchema,
  population: text(500).min(1),
  source: z.object({ label: text(300).nullable(), nature: z.enum(['OBSERVED', 'DECLARED', 'ESTIMATED']), observedOn: daySchema.nullable(), deliveredOn: daySchema.nullable(), readAt: instantSchema }).strict(),
}).strict()
export type CalculationReference = z.infer<typeof referenceSchema>
export const referencesSchema = z.array(referenceSchema).max(200).superRefine((refs, ctx) => {
  if (new Set(refs.map(r => r.id)).size !== refs.length || new Set(refs.map(r => r.key)).size !== refs.length) ctx.addIssue({ code: 'custom', message: 'Identifiant ou paramètre de référence répété.' })
})
export const warningSchema = z.object({ code: identifier, message: text(1000).min(1), parameter: parameterKey.nullable() }).strict()
export const outputSchema = z.object({
  metrics: z.array(z.object({ key: parameterKey, label: text(180).min(1), definition: text(1000).min(1), quantity: quantitySchema }).strict()).min(1).max(200),
  warnings: z.array(warningSchema).max(400),
}).strict().superRefine((v, ctx) => {
  if (new Set(v.metrics.map(m => m.key)).size !== v.metrics.length) ctx.addIssue({ code: 'custom', message: 'Indicateur de résultat répété.' })
})
export type CalculationOutput = z.infer<typeof outputSchema>
export const runSchema = z.object({
  contract: z.literal(CALCULATION_CONTRACT), inputHash: z.string().regex(/^[a-f0-9]{64}$/),
  method: methodReferenceSchema, calculatedAt: instantSchema,
  input: scenarioInputSchema, references: referencesSchema, output: outputSchema,
}).strict().superRefine((v, ctx) => {
  if (v.method.id !== v.input.method?.id || v.method.version !== v.input.method?.version) ctx.addIssue({ code: 'custom', message: 'Méthode de calcul incohérente.' })
})
export type CalculationRun = z.infer<typeof runSchema>
// Server-owned classification covering the dossier, including frozen references.
// A repository must derive it from actual entities, not trust submitted labels.
export const scenarioScopeSchema = z.object({
  coverage: z.enum(['NATIONAL', 'GOVERNORATES', 'UNCLASSIFIED']),
  governorates: z.array(text(120).min(1)).max(24), exclusivelyOwnNetwork: z.boolean(),
  // Étude d'une station : sa délégation, pour un utilisateur limité à des délégations isolées.
  delegationCode: text(40).min(1).optional(),
}).strict().superRefine((v, ctx) => {
  if (v.coverage === 'GOVERNORATES' && !v.governorates.length) ctx.addIssue({ code: 'custom', message: 'Périmètre territorial vide.' })
  if (v.coverage !== 'GOVERNORATES' && v.governorates.length) ctx.addIssue({ code: 'custom', message: 'Classification territoriale incohérente.' })
})
export type ScenarioScope = z.infer<typeof scenarioScopeSchema>
export const scenarioStateSchema = z.enum(['DRAFT', 'FINAL', 'ARCHIVED'])
export type ScenarioState = z.infer<typeof scenarioStateSchema>
export const scenarioDocumentSchema = z.object({
  contract: z.literal(CALCULATION_CONTRACT), id: identifier, familyId: identifier,
  parentId: identifier.nullable(), revision: z.number().int().positive(), version: z.number().int().positive(),
  tenantId: identifier, authorId: identifier, authorName: text(180).min(1),
  createdAt: instantSchema, updatedAt: instantSchema, state: scenarioStateSchema,
  archivedFrom: z.enum(['DRAFT', 'FINAL']).nullable(), finalizedAt: instantSchema.nullable(),
  scope: scenarioScopeSchema, input: scenarioInputSchema, run: runSchema.nullable(),
}).strict().superRefine((v, ctx) => {
  if ((v.state === 'ARCHIVED') !== (v.archivedFrom !== null)) ctx.addIssue({ code: 'custom', message: 'État d’archive incohérent.' })
  const finalized = v.state === 'FINAL' || v.archivedFrom === 'FINAL'
  if (finalized !== (v.finalizedAt !== null) || finalized && !v.run) ctx.addIssue({ code: 'custom', message: 'Version finalisée sans calcul ou horodatage.' })
  if (Date.parse(v.updatedAt) < Date.parse(v.createdAt)) ctx.addIssue({ code: 'custom', message: 'Horodatages incohérents.' })
  if (v.run && (v.run.input.tool !== v.input.tool || v.run.method.id !== v.run.input.method?.id || v.run.method.version !== v.run.input.method?.version)) ctx.addIssue({ code: 'custom', message: 'Calcul rattaché à un autre outil ou une autre méthode.' })
  if (finalized && v.run && JSON.stringify(v.input) !== JSON.stringify(v.run.input)) ctx.addIssue({ code: 'custom', message: 'Les paramètres d’une version finalisée ont changé.' })
})
export type ScenarioDocument = z.infer<typeof scenarioDocumentSchema>
