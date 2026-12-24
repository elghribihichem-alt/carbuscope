import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  CALCULATION_CONTRACT, scenarioInputSchema, referencesSchema, outputSchema, runSchema,
  instantSchema, parameterKey, scenarioDocumentSchema, type CalculationOutput, type CalculationReference, type CalculationRun,
  type Quantity, type ScenarioInput, type ScenarioDocument,
} from './contract'
import { CalculationContractError } from './rules'

export type CalculationMethod = {
  id: string; version: string; tool: ScenarioInput['tool']
  primaryMetrics: readonly string[]
  // Per-tool validation establishes numeric bounds, compatible populations and units.
  validate: (input: ScenarioInput, values: Readonly<Record<string, Quantity>>, references: readonly CalculationReference[]) => void
  compute: (input: ScenarioInput, values: Readonly<Record<string, Quantity>>, references: readonly CalculationReference[]) => CalculationOutput
}

/** Deterministic JSON: rejects nonfinite, non-JSON and cyclic values instead of losing them. */
export function canonicalJson(value: unknown): string {
  const seen = new Set<object>()
  const encode = (v: unknown): string => {
    if (v === null) return 'null'
    if (typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v)
    if (typeof v === 'number' && Number.isFinite(v)) return JSON.stringify(v)
    if (typeof v !== 'object') throw new CalculationContractError('INVALID_JSON', 'Valeur non sérialisable ou non finie.')
    if (seen.has(v)) throw new CalculationContractError('INVALID_JSON', 'Référence circulaire.')
    if (Object.getOwnPropertySymbols(v).length) throw new CalculationContractError('INVALID_JSON', 'Propriété non JSON.')
    seen.add(v)
    let result: string
    if (Array.isArray(v)) {
      if (Object.keys(v).length !== v.length || Array.from({ length: v.length }, (_, i) => i).some(i => !Object.hasOwn(v, i))) throw new CalculationContractError('INVALID_JSON', 'Liste non canonique.')
      result = '[' + v.map(encode).join(',') + ']'
    } else {
      const prototype = Object.getPrototypeOf(v)
      if (prototype !== Object.prototype && prototype !== null || Object.getOwnPropertySymbols(v).length) throw new CalculationContractError('INVALID_JSON', 'Objet non JSON.')
      const object = v as Record<string, unknown>
      result = '{' + Object.keys(object).sort().map(key => JSON.stringify(key) + ':' + encode(object[key])).join(',') + '}'
    }
    seen.delete(v)
    return result
  }
  return encode(value)
}
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
const copy = <T>(value: T): T => JSON.parse(canonicalJson(value)) as T
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
function parseInputs(raw: unknown, rawReferences: unknown) {
  const input = scenarioInputSchema.parse(raw), references = referencesSchema.parse(rawReferences)
  const selected = new Set(input.referenceIds)
  if (selected.size !== references.length || references.some(ref => !selected.has(ref.id))) throw new CalculationContractError('REFERENCE_MISMATCH', 'Les références résolues ne correspondent pas à la sélection.')
  const ordered = [...references].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  return { input, references: ordered }
}
export function calculationFingerprint(input: unknown, references: unknown): string {
  const parsed = parseInputs(input, references)
  // readAt is an audit timestamp, never a mathematical input. A fresh authorized
  // read of unchanged source data must not force an endless recalculation loop.
  const semanticReferences = parsed.references.map(ref => ({ ...ref, source: {
    label: ref.source.label, nature: ref.source.nature,
    observedOn: ref.source.observedOn, deliveredOn: ref.source.deliveredOn,
  } }))
  return hash({ contract: CALCULATION_CONTRACT, input: parsed.input, references: semanticReferences })
}
function resolveValues(input: ScenarioInput, references: CalculationReference[]) {
  const values: Record<string, Quantity> = Object.create(null)
  for (const ref of references) values[ref.key] = copy(ref.quantity)
  for (const hyp of input.hypotheses) {
    const ref = references.find(ref => ref.key === hyp.key)
    if (ref ? hyp.overridesReferenceId !== ref.id : hyp.overridesReferenceId !== null) throw new CalculationContractError('AMBIGUOUS_OVERRIDE', 'Le remplacement d’une référence doit être explicite et correspondre au paramètre.')
    values[hyp.key] = copy(hyp.quantity)
  }
  return values
}
export function calculationReadiness(input: ScenarioInput): string[] {
  const issues: string[] = []
  if (input.title.length < 3) issues.push('Nommez le scénario avec au moins trois caractères.')
  if (input.question.length < 10) issues.push('Précisez la question étudiée en dix caractères au moins.')
  if (!input.method) issues.push('Choisissez une méthode versionnée.')
  if (!input.context.period || !input.context.asOf || !input.context.timeBasis) issues.push('Renseignez la période, la date de référence et la base de temps.')
  if (!input.context.target && !input.context.governorates.length) issues.push('Identifiez la cible ou le territoire étudié.')
  if (input.hypotheses.some(h => h.quantity.state === 'KNOWN' && h.justification.length < 5)) issues.push('Justifiez les hypothèses renseignées.')
  return issues
}

export function numericParameter(values: Readonly<Record<string, Quantity>>, key: string, unit: Quantity['unit'], bounds: {min?: number; max?: number; strictlyPositive?: boolean; integer?: boolean} = {}): number {
  const quantity = values[key]
  if (!quantity || quantity.state !== 'KNOWN') throw new CalculationContractError('MISSING_VALUE', `Valeur requise : ${key}.`)
  if (quantity.unit !== unit || typeof quantity.value !== 'number' || !Number.isFinite(quantity.value)) throw new CalculationContractError('UNIT_MISMATCH', `Unité ou type incompatible : ${key}.`)
  const value = quantity.value
  if (bounds.min !== undefined && value < bounds.min || bounds.max !== undefined && value > bounds.max || bounds.strictlyPositive && value <= 0 || bounds.integer && !Number.isSafeInteger(value)) throw new CalculationContractError('OUT_OF_RANGE', `Valeur hors des bornes : ${key}.`)
  return value
}

/** Only an authorized server repository may provide these resolved references and method. */
export function executeCalculation(raw: unknown, rawReferences: unknown, method: CalculationMethod, at: string): CalculationRun {
  const timestamp = instantSchema.parse(at), { input, references } = parseInputs(raw, rawReferences)
  const readiness = calculationReadiness(input)
  if (readiness.length) throw new CalculationContractError('INCOMPLETE', readiness.join(' '))
  if (input.tool !== method.tool || input.method?.id !== method.id || input.method.version !== method.version) throw new CalculationContractError('METHOD_MISMATCH', 'La méthode ne correspond pas au type ou à la version du scénario.')
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(timestamp))
  const part = (key: string) => parts.find(p => p.type === key)!.value
  const today = `${part('year')}-${part('month')}-${part('day')}`
  for (const ref of references) {
    if (Date.parse(ref.source.readAt) > Date.parse(timestamp) || ref.source.deliveredOn && ref.source.deliveredOn > today || ref.source.observedOn && (ref.source.observedOn > today || ref.source.observedOn > input.context.asOf!)) throw new CalculationContractError('FUTURE_REFERENCE', 'La date d’une référence est incompatible avec la date du calcul ou de référence.')
  }
  const values = resolveValues(input, references)
  const immutableInput = freeze(copy(input)), immutableReferences = freeze(copy(references)), immutableValues = freeze(values)
  method.validate(immutableInput, immutableValues, immutableReferences)
  const output = outputSchema.parse(method.compute(immutableInput, immutableValues, immutableReferences))
  const primary = z.array(parameterKey).min(1).max(200).parse(method.primaryMetrics)
  if (new Set(primary).size !== primary.length || primary.some(key => !output.metrics.some(metric => metric.key === key && metric.quantity.state === 'KNOWN'))) throw new CalculationContractError('INCOMPLETE_OUTPUT', 'Le résultat principal est absent ou indisponible.')
  // Validate raw output before any JSON clone: NaN/Infinity must never become null.
  const warnings = [...output.warnings]
  for (const ref of references) if (!ref.source.label || !ref.source.observedOn) warnings.push({ code: 'INCOMPLETE_PROVENANCE', message: 'Source ou date de relevé non renseignée pour cette référence.', parameter: ref.key })
  return freeze(runSchema.parse({ contract: CALCULATION_CONTRACT, inputHash: calculationFingerprint(input, references), method: input.method, calculatedAt: timestamp, input, references, output: { ...output, warnings } }))
}

export function currentRun(run: CalculationRun | null, input: ScenarioInput, references: CalculationReference[]): boolean {
  if (!run) return false
  try {
    const parsed = runSchema.parse(run)
    return parsed.inputHash === calculationFingerprint(parsed.input, parsed.references) && parsed.inputHash === calculationFingerprint(input, references)
  } catch { return false }
}
/** Caller must authorize FINALIZE, check document version and commit with audit atomically. */
export function buildFinalSnapshot(doc: ScenarioDocument, references: CalculationReference[], method: CalculationMethod, at: string): CalculationRun {
  doc = scenarioDocumentSchema.parse(doc)
  if (doc.state !== 'DRAFT') throw new CalculationContractError('FROZEN', 'Créez une nouvelle révision pour modifier cette version.')
  if (!currentRun(doc.run, doc.input, references)) throw new CalculationContractError('STALE_RESULT', 'Le résultat doit être recalculé avant finalisation.')
  const authoritative = executeCalculation(doc.input, references, method, at)
  if (hash(authoritative.output) !== hash(doc.run!.output)) throw new CalculationContractError('CHANGED_RESULT', 'Le moteur ne restitue plus le résultat calculé. Recalculez et vérifiez la méthode.')
  return freeze(copy(authoritative))
}

/** Verify a frozen record without executing its historical method. Access remains a repository responsibility. */
export function readFrozenCalculation(raw: unknown): CalculationRun {
  const doc = scenarioDocumentSchema.parse(raw)
  if (doc.state !== 'FINAL' && doc.archivedFrom !== 'FINAL' || !doc.run || !currentRun(doc.run, doc.input, doc.run.references)) throw new CalculationContractError('INVALID_SNAPSHOT', 'Le calcul figé est absent ou incohérent.')
  return freeze(copy(doc.run))
}
