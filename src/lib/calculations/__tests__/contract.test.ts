import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CALCULATION_CONTRACT, quantitySchema, scenarioInputSchema, scenarioDocumentSchema, type CalculationReference, type ScenarioDocument, type ScenarioInput, type Quantity } from '../contract'
import { canonicalJson, calculationFingerprint, executeCalculation, numericParameter, currentRun, buildFinalSnapshot, readFrozenCalculation, type CalculationMethod } from '../engine.server'
import { CalculationContractError, nextScenarioState, requireExpectedVersion, requireEditable, requireScenarioAccess } from '../rules'
import type { SessionUser } from '@/lib/types'

// Isolated fixtures only; this method is not a product model and is never registered.
const at = '2026-11-27T12:00:00Z'
const q = (value: number, unit: Quantity['unit']): Quantity => ({ state: 'KNOWN', value, unit })
const unknown = (unit: Quantity['unit']): Quantity => ({ state: 'UNKNOWN', value: null, unit, reason: 'À recueillir' })
function input(): ScenarioInput { return scenarioInputSchema.parse({
  tool: 'STATION_ECONOMY', title: 'Essai isolé', question: 'Vérifier le contrat sans modèle financier réel.',
  context: { country: 'TN', timezone: 'Africa/Tunis', governorates: [{ id: 'TN-11', label: 'Tunis' }], delegations: [], district: null, target: null, period: { start: '2027-01-01', end: '2027-12-31' }, asOf: '2026-11-27', timeBasis: 'CALENDAR' },
  method: { id: 'TEST-METHOD', version: '1' }, referenceIds: ['ref-price'],
  hypotheses: [{ key: 'amount', quantity: q(100, 'TND'), justification: 'Valeur synthétique de test', overridesReferenceId: null, proposedBySoftware: false }],
}) }
function references(): CalculationReference[] { return [{ id: 'ref-price', key: 'price', revision: 'test-1', quantity: q(2.5, 'TND_per_litre'), population: 'Cas de test, pas une référence de prix réelle', source: { label: 'Fixture locale', nature: 'DECLARED', observedOn: '2026-11-26', deliveredOn: '2026-11-26', readAt: at } }] }
const method: CalculationMethod = {
  id: 'TEST-METHOD', version: '1', tool: 'STATION_ECONOMY', primaryMetrics: ['volume'],
  validate: (_input, values) => { numericParameter(values, 'amount', 'TND', { min: 0 }); numericParameter(values, 'price', 'TND_per_litre', { strictlyPositive: true }) },
  compute: (_input, values) => ({ metrics: [{ key: 'volume', label: 'Volume de test', definition: 'Division de test, sans modèle commercial.', quantity: q(numericParameter(values, 'amount', 'TND') / numericParameter(values, 'price', 'TND_per_litre'), 'litres') }], warnings: [] }),
}
function draft(): ScenarioDocument { const values = input(); return { contract: CALCULATION_CONTRACT, id: 'test-draft', familyId: 'test-family', parentId: null, revision: 1, version: 1, tenantId: 'tenant-A', authorId: 'test-user', authorName: 'Fixture', createdAt: at, updatedAt: at, state: 'DRAFT', archivedFrom: null, finalizedAt: null, scope: { coverage: 'GOVERNORATES', governorates: ['Tunis'], exclusivelyOwnNetwork: true }, input: values, run: executeCalculation(values, references(), method, at) } }
function actor(actions: string[] = ['read', 'create', 'update', 'manage', 'delete', 'export']): SessionUser {
  return { id: 'test-user', name: 'Fixture', role: 'ADMIN', tenantId: 'tenant-A', brandSlug: 'agil', matrix: { tenantId: 'tenant-A', enabled: true, isOwner: false, disabledModules: [], permissions: { calculations: actions }, stationScope: { type: 'ALL', gouvernorats: [] }, revision: 'test-access' } } as unknown as SessionUser
}
function code(expected: string) { return (error: unknown) => error instanceof CalculationContractError && error.code === expected }

test('client input cannot inject tenant, results, authorship or unknown fields', () => {
  for (const key of ['tenantId', 'result', 'run', 'authorId', 'state']) assert.equal(scenarioInputSchema.safeParse({ ...input(), [key]: 'injected' }).success, false)
})
test('zero, unknown and not applicable remain separate; no coercion to zero', () => {
  assert.deepEqual(quantitySchema.parse(q(0, 'TND')), q(0, 'TND'))
  assert.deepEqual(quantitySchema.parse(unknown('TND')), unknown('TND'))
  assert.equal(quantitySchema.safeParse({ state: 'KNOWN', unit: 'TND', value: null }).success, false)
  assert.equal(quantitySchema.safeParse({ state: 'KNOWN', unit: 'TND', value: '2.5' }).success, false)
  assert.equal(quantitySchema.safeParse({ state: 'NOT_APPLICABLE', value: null, unit: 'TND', reason: 'Hors programme' }).success, true)
})
test('nonfinite quantities, duplicate parameters and invalid calendar periods rejected', () => {
  for (const value of [NaN, Infinity, -Infinity]) assert.equal(quantitySchema.safeParse(q(value, 'TND')).success, false)
  const p = input(); p.hypotheses.push(p.hypotheses[0]); assert.equal(scenarioInputSchema.safeParse(p).success, false)
  const bad = input(); bad.context.period!.start = '2027-02-29'; assert.equal(scenarioInputSchema.safeParse(bad).success, false)
  const reversed = input(); reversed.context.period!.end = '2026-12-31'; assert.equal(scenarioInputSchema.safeParse(reversed).success, false)
})
test('incomplete drafts can be parsed but cannot run', () => {
  const p = input(); p.title = ''; p.context.period = null; p.method = null
  assert.equal(scenarioInputSchema.safeParse(p).success, true)
  assert.throws(() => executeCalculation(p, references(), method, at), code('INCOMPLETE'))
})
test('fingerprint is stable across property order and irrelevant ordering of parameters', () => {
  const p = input(), r = references(), reordered = { hypotheses: p.hypotheses, referenceIds: p.referenceIds, method: p.method, context: p.context, question: p.question, title: p.title, tool: p.tool }
  assert.equal(calculationFingerprint(p, r), calculationFingerprint(reordered, r))
  const second = { ...r[0], id: 'ref-other', key: 'unused', quantity: q(3, 'count') }; p.referenceIds.push(second.id)
  assert.equal(calculationFingerprint(p, [r[0], second]), calculationFingerprint({ ...p, referenceIds: [...p.referenceIds].reverse() }, [second, r[0]]))
})
test('canonical JSON rejects lossy or cyclic data instead of converting to null', () => {
  for (const value of [undefined, NaN, Infinity, new Date(), { missing: undefined }, new Array(2)]) assert.throws(() => canonicalJson(value))
  const cyclic: any = {}; cyclic.self = cyclic; assert.throws(() => canonicalJson(cyclic), code('INVALID_JSON'))
  const sparse: any = new Array(2); sparse[1] = 1; sparse.extra = 1; assert.throws(() => canonicalJson(sparse), code('INVALID_JSON'))
  assert.equal(canonicalJson({ z: -0, a: 1 }), '{"a":1,"z":0}')
})
test('resolved reference selection is exact and cannot silently use another record', () => {
  assert.throws(() => executeCalculation(input(), [], method, at), code('REFERENCE_MISMATCH'))
  const r = references(); r[0].id = 'other-reference'; assert.throws(() => executeCalculation(input(), r, method, at), code('REFERENCE_MISMATCH'))
})
test('reference override requires the matching identifier and remains an explicit hypothesis', () => {
  const p = input(); p.hypotheses.push({ key: 'price', quantity: q(5, 'TND_per_litre'), justification: 'Hypothèse de test', overridesReferenceId: null, proposedBySoftware: false })
  assert.throws(() => executeCalculation(p, references(), method, at), code('AMBIGUOUS_OVERRIDE'))
  p.hypotheses[1].overridesReferenceId = 'ref-price'
  const run = executeCalculation(p, references(), method, at)
  assert.equal(run.output.metrics[0].quantity.value, 20)
  assert.equal(run.references[0].quantity.value, 2.5)
})
test('unknown mandatory values, unit mismatch and zero price block the calculation', () => {
  const r = references(); r[0].quantity = unknown('TND_per_litre'); assert.throws(() => executeCalculation(input(), r, method, at), code('MISSING_VALUE'))
  r[0].quantity = q(2.5, 'TND'); assert.throws(() => executeCalculation(input(), r, method, at), code('UNIT_MISMATCH'))
  r[0].quantity = q(0, 'TND_per_litre'); assert.throws(() => executeCalculation(input(), r, method, at), code('OUT_OF_RANGE'))
})
test('genuine zero and negative results are preserved', () => {
  const p = input(); p.hypotheses[0].quantity = q(0, 'TND'); assert.equal(executeCalculation(p, references(), method, at).output.metrics[0].quantity.value, 0)
  const loss = { ...method, compute: () => ({ metrics: [{ key: 'volume', label: 'Perte de test', definition: 'Valeur négative autorisée pour ce test.', quantity: q(-100, 'TND') }], warnings: [] }) }
  assert.equal(executeCalculation(input(), references(), loss, at).output.metrics[0].quantity.value, -100)
})
test('tool and method versions cannot be mixed or silently upgraded', () => {
  assert.throws(() => executeCalculation(input(), references(), { ...method, tool: 'HUB_ECONOMY' }, at), code('METHOD_MISMATCH'))
  assert.throws(() => executeCalculation(input(), references(), { ...method, version: '2' }, at), code('METHOD_MISMATCH'))
})
test('valid runs freeze detached values without mutating caller inputs', () => {
  const p = input(), r = references(), before = JSON.stringify([p, r]), run = executeCalculation(p, r, method, at)
  assert.equal(JSON.stringify([p, r]), before); assert(Object.isFrozen(run)); assert(Object.isFrozen(run.input.hypotheses[0]))
  p.hypotheses[0].quantity = q(999, 'TND'); r[0].source.label = 'Changed outside'
  assert.equal(run.input.hypotheses[0].quantity.value, 100); assert.equal(run.references[0].source.label, 'Fixture locale')
})
test('future observations rejected but forecast periods and missing provenance stay explicit', () => {
  const r = references(); r[0].source.observedOn = '2026-11-28'; assert.throws(() => executeCalculation(input(), r, method, at), code('FUTURE_REFERENCE'))
  r[0].source.observedOn = null; r[0].source.label = null; const run = executeCalculation(input(), r, method, at)
  assert.equal(run.input.context.period!.start, '2027-01-01'); assert.equal(run.references[0].source.observedOn, null); assert(run.output.warnings.some(w => w.code === 'INCOMPLETE_PROVENANCE'))
})
test('Tunisia day boundary is based on explicit server instant', () => {
  const p = input(), r = references(); p.context.asOf = '2026-11-28'; r[0].source.observedOn = '2026-11-28'
  assert.doesNotThrow(() => executeCalculation(p, r, method, '2026-11-27T23:30:00Z'))
})
test('invalid or unavailable primary output cannot become a valid result', () => {
  assert.throws(() => executeCalculation(input(), references(), { ...method, compute: () => ({ metrics: [{ key: 'volume', label: 'Test', definition: 'Test', quantity: q(Infinity, 'litres') }], warnings: [] }) }, at))
  assert.throws(() => executeCalculation(input(), references(), { ...method, compute: () => ({ metrics: [{ key: 'volume', label: 'Test', definition: 'Test', quantity: unknown('litres') }], warnings: [] }) }, at), code('INCOMPLETE_OUTPUT'))
})
test('changing parameters, references or method makes the old result stale', () => {
  const doc = draft(); assert(currentRun(doc.run, doc.input, references()))
  const changed = input(); changed.hypotheses[0].quantity = q(101, 'TND'); assert.equal(currentRun(doc.run, changed, references()), false)
  const r = references(); r[0].revision = 'new-source'; assert.equal(currentRun(doc.run, doc.input, r), false)
  const version = input(); version.method!.version = '2'; assert.equal(currentRun(doc.run, version, references()), false)
  doc.input = changed; assert.throws(() => buildFinalSnapshot(doc, references(), method, at), code('STALE_RESULT'))
})
test('finalization recomputes instead of trusting a tampered client result', () => {
  const doc = draft(); doc.run = structuredClone(doc.run); doc.run!.output.metrics[0].quantity = q(9999, 'litres')
  assert.throws(() => buildFinalSnapshot(doc, references(), method, at), code('CHANGED_RESULT'))
})
test('fresh read timestamps do not invalidate unchanged references or block finalization', () => {
  const doc = draft(), refreshed = references(); refreshed[0].source.readAt = '2026-11-27T12:01:00Z'
  assert.equal(currentRun(doc.run, doc.input, refreshed), true)
  const final = buildFinalSnapshot(doc, refreshed, method, '2026-11-27T12:02:00Z')
  assert.equal(final.output.metrics[0].quantity.value, 40)
  assert.equal(final.references[0].source.readAt, '2026-11-27T12:01:00Z')
  assert.equal(doc.run!.references[0].source.readAt, at)
  refreshed[0].source.observedOn = '2026-11-25'; assert.equal(currentRun(doc.run, doc.input, refreshed), false)
})
test('frozen version can be read without executing an unavailable historical engine', () => {
  const doc = draft(); doc.run = buildFinalSnapshot(doc, references(), method, at); doc.state = 'FINAL'; doc.finalizedAt = at
  assert.equal(readFrozenCalculation(doc).output.metrics[0].quantity.value, 40)
  assert.throws(() => requireEditable(doc), code('FROZEN'))
  const corrupted = structuredClone(doc); corrupted.run!.inputHash = '0'.repeat(64); assert.throws(() => readFrozenCalculation(corrupted), code('INVALID_SNAPSHOT'))
  const changed = structuredClone(doc); changed.input.hypotheses[0].quantity = q(3, 'TND'); assert.equal(scenarioDocumentSchema.safeParse(changed).success, false)
})
test('archive restore preserves final status and revision creates a new draft', () => {
  assert.deepEqual(nextScenarioState('FINAL', null, 'ARCHIVE'), { state: 'ARCHIVED', archivedFrom: 'FINAL', createsDocument: false })
  assert.deepEqual(nextScenarioState('ARCHIVED', 'FINAL', 'RESTORE'), { state: 'FINAL', archivedFrom: null, createsDocument: false })
  assert.equal(nextScenarioState('FINAL', null, 'REVISE').createsDocument, true)
  assert.throws(() => nextScenarioState('FINAL', null, 'UPDATE'), code('INVALID_TRANSITION'))
  assert.throws(() => nextScenarioState('DRAFT', null, 'RESTORE'), code('INVALID_TRANSITION'))
})
test('obsolete technical versions cannot overwrite newer state', () => {
  assert.doesNotThrow(() => requireExpectedVersion(4, 4))
  for (const expected of [3, 5, NaN, 0, 4.1]) assert.throws(() => requireExpectedVersion(4, expected), code('VERSION_CONFLICT'))
})
test('foreign tenant, disabled Matrice, revoked rights and platform impersonation are refused', () => {
  const doc = draft(), a = actor(); assert.doesNotThrow(() => requireScenarioAccess(a, 'READ', doc))
  assert.throws(() => requireScenarioAccess(a, 'READ', { ...doc, tenantId: 'tenant-B' }), code('FORBIDDEN'))
  a.matrix!.enabled = false; assert.throws(() => requireScenarioAccess(a, 'READ', doc), code('FORBIDDEN'))
  assert.throws(() => requireScenarioAccess(actor([]), 'READ', doc), code('FORBIDDEN'))
  const root = actor(); root.role = 'SUPER_ADMIN'; assert.throws(() => requireScenarioAccess(root, 'CREATE', doc), code('FORBIDDEN'))
})
test('territorial permissions apply to historical snapshots and exports as well', () => {
  const a = actor(); a.matrix!.stationScope = { type: 'GOVERNORATS', gouvernorats: ['Tunis'] }
  assert.doesNotThrow(() => requireScenarioAccess(a, 'EXPORT', draft()))
  for (const action of ['READ', 'EXPORT', 'FINALIZE'] as const) assert.throws(() => requireScenarioAccess(a, action, { tenantId: 'tenant-A', scope: { coverage: 'GOVERNORATES', governorates: ['Tunis', 'Sfax'], exclusivelyOwnNetwork: true } }), code('FORBIDDEN'))
  assert.throws(() => requireScenarioAccess(a, 'READ', { tenantId: 'tenant-A', scope: { coverage: 'UNCLASSIFIED', governorates: [], exclusivelyOwnNetwork: false } }), code('FORBIDDEN'))
})
test('observer and own-network permissions fail closed without granting source modules', () => {
  const observer = actor(['read']); requireScenarioAccess(observer, 'READ', draft())
  for (const action of ['CREATE', 'UPDATE', 'CALCULATE', 'FINALIZE', 'EXPORT', 'ARCHIVE'] as const) assert.throws(() => requireScenarioAccess(observer, action, draft()), code('FORBIDDEN'))
  const own = actor(); own.matrix!.stationScope = { type: 'OWN_NETWORK', gouvernorats: [] }; requireScenarioAccess(own, 'READ', draft())
  assert.throws(() => requireScenarioAccess(own, 'READ', { tenantId: 'tenant-A', scope: { ...draft().scope, exclusivelyOwnNetwork: false } }), code('FORBIDDEN'))
  assert.equal(actor().matrix!.permissions.stations, undefined)
})
