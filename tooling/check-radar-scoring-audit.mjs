import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import ts from 'typescript'

function load(file, dependencies = {}, cache = new Map()) {
  file = path.resolve(file)
  if (cache.has(file)) return cache.get(file).exports
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const unit = { exports: {} }; cache.set(file, unit)
  new Function('module', 'exports', 'require', compiled)(unit, unit.exports, name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name]
    if (name === '@prisma/client') return {}
    if (name === '@/lib/statut-station' || name.startsWith('@/lib/territoire/')) return load(path.resolve('src', name.slice(2) + '.ts'), dependencies, cache)
    if (!name.startsWith('.')) throw Error(`Unexpected import: ${name}`)
    return load(path.resolve(path.dirname(file), name + '.ts'), dependencies, cache)
  })
  return unit.exports
}
const { auditScoring, SCORING_METHOD_REVIEWED } = load('src/lib/radar/scoring-audit.ts')
assert.equal(SCORING_METHOD_REVIEWED, false)
const { scoreGouvernorats } = load('src/lib/radar/scoring.ts')
const weights = { parc: 30, purchasing: 20, trafic: 25, concurrence: 15, foncier: 10 }
const inputs = {
  governorats: [
    { name: 'Tunis', vehicles: 1000, population: 10000, stationsInService: 2, purchasing: { index: 60 }, land: { pricePerM2: 200, availability: 30 } },
    { name: 'Sousse', vehicles: 2000, population: 15000, stationsInService: 4, purchasing: { index: 75 }, land: { pricePerM2: 300, availability: 50 } },
    { name: 'Kairouan', vehicles: 3000, population: 20000, stationsInService: 5, purchasing: { index: 50 }, land: { pricePerM2: 400, availability: 60 } },
  ],
  roads: [{ tmj: 100, heavyVehiclePct: 0, segments: [[10.18, 36.8], [10.63, 35.83], [10.09, 35.68]] }], delegations: [],
}
const official = scoreGouvernorats(inputs, weights), audit = auditScoring(inputs, weights)
for (const row of audit) {
  assert.equal(row.score, official.find(item => item.name === row.name).score, 'Complete inputs preserve the existing numerical formula')
  assert(Math.abs(row.criteria.reduce((sum, criterion) => sum + criterion.effectiveWeight, 0) - 100) < 1e-8)
  assert(Math.abs(row.criteria.reduce((sum, criterion) => sum + criterion.contribution, 0) - row.score) <= .051)
  assert.equal(row.coverage, 100)
  assert.equal(row.hasAssumptions, true)
  assert.equal(row.criteria.find(item => item.key === 'trafic').status, 'ESTIMATED')
  assert.equal(row.criteria.find(item => item.key === 'parc').source, null, 'No invented INS attribution')
}
const incomplete = structuredClone(inputs)
Object.assign(incomplete.governorats[0], { purchasing: null, land: null, stationsInService: 0 })
incomplete.roads = []
const missing = auditScoring(incomplete, weights)[0]
assert.equal(missing.score, null)
assert.equal(missing.missing, 4)
assert.equal(missing.coverage, 30)
for (const row of missing.criteria.filter(row => row.key !== 'parc')) { assert.equal(row.value, null); assert.equal(row.contribution, null); assert.equal(row.status, 'MISSING') }
const parcOnly = auditScoring(incomplete, { parc: 100, purchasing: 0, trafic: 0, concurrence: 0, foncier: 0 })[0]
assert.equal(parcOnly.score, 0, 'A legitimate zero criterion is retained')
assert.equal(parcOnly.coverage, 100)
assert.equal(parcOnly.missing, 0)
for (const value of [0, -1, NaN, Infinity, 101]) {
  const invalid = value === 0 ? { parc: 0, purchasing: 0, trafic: 0, concurrence: 0, foncier: 0 } : { ...weights, parc: value }
  const row = auditScoring(inputs, invalid)[0]
  assert.equal(row.weightsValid, false)
  assert.equal(row.score, null)
}
const doubled = Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, value * 2]))
assert.deepEqual(auditScoring(inputs, doubled).map(row => row.score), audit.map(row => row.score))
const badLand = structuredClone(inputs); badLand.governorats[0].land.pricePerM2 = null
assert.equal(auditScoring(badLand, weights)[0].criteria.find(row => row.key === 'foncier').value, null)
const badPpa = structuredClone(inputs); badPpa.governorats[0].purchasing.index = 101
assert.equal(auditScoring(badPpa, weights)[0].score, null)
const restricted = { ...inputs, provenance: { governorats: {}, purchasing: {}, land: {}, stations: {}, roads: { count: 1, source: null, observedOn: null }, restricted: true } }
assert.equal(auditScoring(restricted, weights)[0].criteria.find(row => row.key === 'concurrence').value, null)
assert.equal(auditScoring(restricted, weights)[0].score, null)
assert.equal(auditScoring({ governorats: [], roads: [], delegations: [] }, weights).length, 0)
assert.equal(inputs.governorats[0].purchasing.index, 60, 'Local scenarios leave their input reference intact')

let actor = { id: 'a', tenantId: 'a', role: 'ADMIN', matrix: { stationScope: { type: 'ALL' } } }
const govs = [{ name: 'Manouba', population: 1000, vehicles: 100, estimated: false, updatedAt: null }]
const station = (id, status, unknownFields = []) => ({ id, gouvernorat: 'La Manouba', status, source: { provider: 'Livraison privée', file: actor.tenantId + '.xlsx', deliveryDate: '2026-11-19', unknownFields } })
const db = {
  governoratStat: { findMany: async () => govs }, purchasingPower: { findMany: async () => [{ gouvernorat: 'La Manouba', index: 65, estimated: true, updatedAt: new Date('2026-11-01') }] },
  landIndicator: { findMany: async () => [] }, roadAxis: { findMany: async () => [] },
  demographicDelegation: { findMany: async () => [{ gouvernorat: 'Manouba', delegation: 'Test', population: null, vehiclesLight: 10, vehiclesUtility: null, vehiclesHeavy: null, vehiclesBuses: null, vehiclesMotorcycles: null }] },
  station: { groupBy: () => { throw Error('Raw station groups bypass private overrides') } },
}
const tenantActors = []
const server = load('src/app/api/radar/_lib.ts', {
  '@/lib/road-axes': { sommetsAxe: value => Array.isArray(value) ? value : [] },
  '@/lib/db': { db }, '@/lib/auth': { getSessionUser: async () => actor },
  '@/lib/tenant/stations': { loadTenantStations: async user => { tenantActors.push(user); return user.tenantId === 'a' ? [station('1', 'ACTIVE'), station('2', 'UNKNOWN'), station('3', 'ACTIVE', ['status'])] : [station('4', 'RENOVATION'), station('5', 'ACTIVE')] } },
  '@/lib/serialize': { serializeStation: value => value },
  '@/lib/station-source': { stationFieldKnown: (station, field) => !station.source.unknownFields.includes(field) },
  '@/lib/territoire/referentiel': { nomsEnseigne: async () => ({ noms: new Map([['TN-14', 'Manouba centre']]) }) },
  '@/lib/tenant/prisma-scope': { TenantScopeError: class extends Error {} },
  '@/lib/tenant/districts': { loadDistricts: async () => ({ districts: [{ name: 'Grand Tunis', gouvernorats: ['Manouba'] }] }) },
})
const first = await server.loadScoringInputs()
assert.equal(first.governorats[0].stationsInService, 3, 'État inconnu : station comptée, par présomption d’existence')
assert.equal(first.governorats[0].nom, 'Manouba centre', 'Nom affiché : celui de l’enseigne')
assert.equal(first.governorats[0].name, 'Manouba', 'La valeur enregistrée ne change pas')
assert.equal(first.governorats[0].purchasing.index, 65)
assert.equal(first.provenance.stations['TN-14'].unknownStatus, 2)
assert.equal(first.provenance.purchasing['TN-14'].source, null)
assert.equal(first.provenance.purchasing['TN-14'].updatedAt, '2026-11-01T00:00:00.000Z')
assert.equal(first.delegations[0].population, null, 'No local population imputation')
assert.equal(first.delegations[0].parcComplete, false)
assert.equal(tenantActors[0], actor)
actor = { ...actor, id: 'b', tenantId: 'b', matrix: { stationScope: { type: 'OWN_NETWORK' } } }
const second = await server.loadScoringInputs()
assert.equal(second.governorats[0].stationsInService, 2)
assert.equal(second.provenance.restricted, true)
assert.deepEqual(second.provenance.stations['TN-14'].sources, ['Livraison privée · b.xlsx'])
assert.deepEqual(first.provenance.stations['TN-14'].sources, ['Livraison privée · a.xlsx'])
assert.equal(first.provenance.restricted, false)
actor = null
await assert.rejects(server.loadScoringInputs(), /Connexion requise/)
actor = { id: 'a', tenantId: 'a', role: 'ADMIN', matrix: {} }
const historical = { id: 'historical-a', gouvernorat: 'Tunis', type: 'OPPORTUNITE', score: 80, threshold: 70, message: 'Signal antérieur', acknowledged: false, acknowledgedBy: null, createdAt: new Date('2026-11-01') }
const guardedAlerts = load('src/app/api/radar/alerts/route.ts', {
  'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
  '@/lib/db': { db: { zoneAlert: { findMany: async query => { assert.equal(query.where.tenantId, 'a'); return [historical] }, create: () => { throw Error('No automatic signal during method review') } } } },
  '@/lib/auth': { getSessionUser: async () => actor }, '@/lib/sa-server': { logAudit: () => { throw Error('No mutation during review') } },
  '@/lib/tenant/matrix-route-guard': { withMatrix: handler => handler }, '@/lib/tenant/route-errors': { withTenantErrors: handler => handler },
  '@/lib/tenant/matrix-policy': { allows: () => true }, '@/lib/radar/scoring-audit': { SCORING_METHOD_REVIEWED }, '@/lib/radar/scoring': {},
  '../_lib': { loadConfig: () => { throw Error('Detection must wait for method validation') }, loadScoringInputs: () => { throw Error('No auto detection') }, requireSessionOr401: async () => ({ ok: true }) },
})
const signalResponse = await guardedAlerts.GET()
const signalBody = await signalResponse.json()
assert.equal(signalBody.newCount, 0)
assert.equal(signalBody.detectionStatus, 'METHOD_REVIEW')
assert.equal(signalBody.alerts[0].id, historical.id, 'Historical tenant signals are preserved')
// Deux lignes d'une même délégation officielle : additionnées, une seule ligne.
actor = { id: 'a', tenantId: 'a', role: 'ADMIN', matrix: { stationScope: { type: 'ALL' } } }
const ligne = (delegation, population) => ({ gouvernorat: 'Manouba', governorateCode: 'TN-14', delegationCode: 'DIS-X', delegation, population, vehiclesLight: 10, vehiclesUtility: 1, vehiclesHeavy: 1, vehiclesBuses: 1, vehiclesMotorcycles: 1 })
db.demographicDelegation.findMany = async () => [ligne('Moknine', 100), ligne('Sidi Bennour', 40)]
const fusion = (await server.loadScoringInputs()).delegations
assert.deepEqual([fusion.length, fusion[0].population, fusion[0].parc, fusion[0].parcComplete], [1, 140, 28, true])
console.log('Scoring audit: unchanged complete formula, contributions, absent inputs, zero/invalid weights, partial data, no imputation, tenant-private reference and scope checks passed.')
