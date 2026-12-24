const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename)

const { hubSimulationInput, rankHubPoints, unqualifiedHubPosition, hubPositionCounts } = require('../src/lib/hub-simulation.ts')
const input = { level: 'governorate', territory: 'TN-11', radius: 1000, own: 1, rivals: 1 }
const position = (lng, lat = 36.8) => ({ lat, lng })
const station = (id, lng, own, brandId = own ? 'agil' : 'rival') => ({ id, code: id, name: id, brand: brandId, brandId, own, ...position(lng) })

test('keeps each distinct rival brand and excludes stations beyond the circle', () => {
  const result = rankHubPoints([position(10.1)], [station('A', 10.1, true), station('B', 10.103, false), station('C', 10.105, false, 'other'), station('D', 10.2, false)], input)
  assert.equal(result.eligible, true)
  assert.deepEqual(result.points[0].links.map(link => link.id), ['A', 'B', 'C'])
  assert.equal(result.points[0].rivalBrands, 2)
})

test('returns an unmet zone with explicit threshold gaps', () => {
  const result = rankHubPoints([position(10.1), position(10.2)], [station('A', 10.1, true), station('B', 10.2, false)], { ...input, rivals: 2 })
  assert.equal(result.eligible, false)
  assert.equal(result.points.length, 1)
  assert.equal(result.points[0].missingOwn, 0)
  assert.equal(result.points[0].missingRivals, 2)
})

test('keeps a second hub only when it adds stations and excludes duplicate rows', () => {
  const a = station('A', 10.1, true), b = station('B', 10.107, false), c = station('C', 10.115, true), d = station('D', 10.093, false)
  const result = rankHubPoints([position(10.098), position(10.112)], [a, b, c, d, a], input)
  assert.equal(result.points.length, 2)
  assert.equal(result.points[1].shared, 1)
  assert.equal(result.uniqueOwn, 2)
  assert.equal(result.uniqueRivals, 2)
  assert.equal(rankHubPoints([position(10.098), position(10.099)], [a, d], input).points.length, 1)
})

test('keeps zero reachable stations distinct from an approximate placement', () => {
  const result = rankHubPoints([position(10.1)], [station('A', 10.2, true)], input)
  assert.deepEqual(result, { eligible: false, points: [], uniqueOwn: 0, uniqueRivals: 0 })
})

test('requires preset radii and rejects injected or inactive thresholds', () => {
  assert.equal(hubSimulationInput.safeParse(input).success, true)
  for (const change of [{ radius: 999 }, { own: 0, rivals: 0 }, { own: -1 }, { own: 0.1 }, { brand: 'shell' }]) {
    assert.equal(hubSimulationInput.safeParse({ ...input, ...change }).success, false)
  }
})

test('breaks equal concentration by more central links regardless of input order', () => {
  const a = station('A', 10.1, true), b = station('B', 10.101, false)
  const west = position(10.095), central = position(10.1005)
  const first = rankHubPoints([west, central], [a, b], input).points[0]
  const second = rankHubPoints([central, west], [b, a], input).points[0]
  assert.deepEqual(first, second)
  assert.equal(first.lng, central.lng)
})

test('preserves manual placement order and deduplicates station coverage after a move', () => {
  const west = position(10.096), east = position(10.107)
  const placements = [east, west]
  const stations = [station('A', 10.101, true), station('B', 10.11, false), station('C', 10.089, false)]
  const result = rankHubPoints(placements, stations, { ...input, placement: placements })
  assert.deepEqual(result.points.map(point => point.lng), [east.lng, west.lng])
  assert.equal(result.points[1].shared, 1)
  assert.equal(result.uniqueOwn, 1)
  assert.equal(result.uniqueRivals, 2)
  const moved = [east, position(10.2)]
  const rerun = rankHubPoints(moved, stations, { ...input, placement: moved })
  assert.equal(rerun.points.length, 2)
  assert.equal(rerun.points[1].links.length, 0)
  assert.equal(rerun.eligible, false)
})

test('rejects out-of-range coordinates and a third manual placement', () => {
  assert.equal(hubSimulationInput.safeParse({ ...input, placement: [{ lat: 90, lng: 10 }] }).success, false)
  assert.equal(hubSimulationInput.safeParse({ ...input, placement: [position(10), position(10.1), position(10.2)] }).success, false)
})

test('flags imported approximate positions and counts coincident catalogue coordinates', () => {
  assert.equal(unqualifiedHubPosition({ coordinateQuality: 'Approximation ville' }), true)
  assert.equal(unqualifiedHubPosition({ coordinateQuality: 'Rapprochement cartographique' }), true)
  assert.equal(unqualifiedHubPosition({ coordinateQuality: 'Coordonnées source', sharedCoordinates: 'Oui' }), true)
  assert.equal(unqualifiedHubPosition({ coordinateQuality: 'Coordonnées source', sharedCoordinates: 'Non' }), false)
  assert.equal(unqualifiedHubPosition(undefined), false)
  assert.equal(hubPositionCounts([position(10.1), position(10.1), position(10.2)]).get('36.8:10.1'), 2)
})
