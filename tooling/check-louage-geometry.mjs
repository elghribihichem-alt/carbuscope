import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import ts from 'typescript'
const compiled = ts.transpileModule(fs.readFileSync('src/lib/louage-geometry.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const unit = { exports: {} }
new Function('exports', compiled)(unit.exports)
const { inspectLouageGeometry } = unit.exports
const feature = coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })
const collection = features => ({ type: 'FeatureCollection', features })
const chain = inspectLouageGeometry(collection([feature([[10, 35], [10.1, 35]]), feature([[10.1, 35], [10.2, 35]])])).inspection
assert.equal(chain.components, 1)
assert.equal(chain.branchVertices, 0)
assert(chain.geometryKm > 18 && chain.geometryKm < 19)
const gap = inspectLouageGeometry(collection([feature([[10, 35], [10.1, 35]]), feature([[10.10001, 35], [10.2, 35]])])).inspection
assert.equal(gap.components, 2) // Even a small gap is never silently joined.
const crossing = inspectLouageGeometry(collection([feature([[10, 35], [10.2, 35.2]]), feature([[10, 35.2], [10.2, 35]])])).inspection
assert.equal(crossing.components, 2) // A geometric crossing may be a bridge, not a connected junction.
const branch = inspectLouageGeometry(collection([feature([[10, 35], [10.1, 35]]), feature([[10.1, 35], [10.2, 35]]), feature([[10.1, 35], [10.1, 35.1]])])).inspection
assert.equal(branch.components, 1)
assert.equal(branch.branchVertices, 1)
assert.throws(() => inspectLouageGeometry(collection([])))
assert.throws(() => inspectLouageGeometry(collection([feature([[35, 10], [35.1, 10.1]])])))
assert.throws(() => inspectLouageGeometry(collection([feature([[10, 35], [NaN, 35]])])))
assert.throws(() => inspectLouageGeometry({ ...collection([feature([[10, 35], [10.1, 35]])]), crs: { properties: { name: 'EPSG:3857' } } }))
const bytes = fs.readFileSync('public/maps/louages/kairsou.geojson')
const manifest = JSON.parse(fs.readFileSync('src/data/louages/kairouan-sousse.json', 'utf8'))
assert.equal(bytes.length, manifest.bytes)
assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256)
const actual = inspectLouageGeometry(JSON.parse(bytes)).inspection
assert.deepEqual(actual, manifest.inspection)
assert.equal(actual.features, 59)
assert.equal(actual.components, 30)
assert.equal(manifest.readyForOperations, false)
assert.equal(manifest.direction, 'UNDETERMINED')
assert.equal(manifest.realPathDeclaredOn, '2026-11-19')
assert.equal('fleet' in manifest, false)
assert.equal('outward' in manifest, false)
assert.equal('inward' in manifest, false)
console.log('PASS — geometry validation, exact topology, gaps, crossings, branches, delivered checksum, 59 source features, no inferred operations')
