/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner loading the production TypeScript module. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

// Exercise the production comparator without a database or browser.
require.extensions['.ts'] = (module, file) => {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  module._compile(result.outputText, file)
}
const { sortShadowSites } = require('../src/lib/shadow-v2/register-sort.ts')

function site(id, code, governorate, delegation = '') {
  return {
    id, code, label: code, type: 'GARAGE', address: '', lat: 36.8, lng: 10.2, version: 1,
    shared: false, createdAt: '2026-11-01T09:00:00Z',
    location: {
      status: 'RESOLVED', datasetVersion: null, positionAccuracyM: null, positionCapturedAt: null,
      governorates: governorate ? [{ code: governorate, name: governorate }] : [],
      delegations: delegation ? [{ code: delegation, name: delegation }] : [],
    },
  }
}
function observation(siteId, observedAt, status = 'DRAFT', confidence = 'MEDIUM') {
  return {
    id: siteId + '-' + observedAt, siteId, status, version: 1,
    values: { observedAt, activity: 'ACTIVE', sourceKind: 'FIELD', sourceReference: 'Relevé terrain', confidence, products: [], notes: '' },
    authorId: 'test-author', authorName: 'Test', verifiedBy: null, validatedBy: null,
    receivedAt: observedAt, updatedAt: observedAt, submittedAt: null, verifiedAt: null, validatedAt: null,
  }
}

const sites = [site('a', 'SM-10', 'Tunis', 'La Marsa'), site('b', 'SM-2', 'Bizerte'), site('c', 'SM-3', 'Tunis', 'Carthage'), site('d', 'SM-4', '')]
const observations = new Map([
  ['a', [observation('a', '2026-11-10T09:00:00Z', 'DRAFT', 'LOW'), observation('a', '2026-11-01T09:00:00Z', 'VALIDATED', 'HIGH')]],
  ['b', [observation('b', '2026-11-11T09:00:00Z', 'SUBMITTED', 'HIGH')]],
  ['c', [observation('c', '2026-11-13T09:00:00Z', 'VERIFIED')]],
])
const before = JSON.stringify({ sites, observations: [...observations] })
const ids = criteria => sortShadowSites(sites, observations, criteria).map(site => site.id)

assert.deepEqual(ids([{ field: 'governorate', direction: 'asc' }, { field: 'observedAt', direction: 'desc' }]), ['b', 'c', 'a', 'd'])
assert.deepEqual(ids([{ field: 'governorate', direction: 'desc' }, { field: 'delegation', direction: 'asc' }]), ['c', 'a', 'b', 'd'])
assert.deepEqual(ids([{ field: 'observedAt', direction: 'asc' }]), ['a', 'b', 'c', 'd'])
assert.deepEqual(ids([{ field: 'observedAt', direction: 'desc' }]), ['c', 'b', 'a', 'd'])
assert.deepEqual(ids([{ field: 'code', direction: 'asc' }]), ['b', 'c', 'd', 'a'])
assert.deepEqual(ids([{ field: 'confidence', direction: 'desc' }]), ['b', 'c', 'a', 'd'])
assert.equal(ids([{ field: 'observations', direction: 'asc' }])[0], 'd')
assert.equal(ids([{ field: 'observations', direction: 'desc' }])[0], 'a')
assert.deepEqual(ids([]), ['b', 'c', 'd', 'a'])
assert.deepEqual(sortShadowSites([], observations, []), [])
assert.equal(JSON.stringify({ sites, observations: [...observations] }), before)

// The older validated observation must not replace the current draft in sorting.
const currentStatuses = ids([{ field: 'status', direction: 'asc' }])
assert.ok(currentStatuses.indexOf('a') > currentStatuses.indexOf('b'))
assert.ok(currentStatuses.indexOf('a') > currentStatuses.indexOf('c'))
assert.equal(currentStatuses.at(-1), 'd')
console.log('Shadow register: 14 regression checks passed.')
