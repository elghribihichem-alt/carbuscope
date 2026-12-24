import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import ts from 'typescript'
function load(file) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const unit = { exports: {} }
  new Function('module', 'exports', 'require', compiled)(unit, unit.exports, relative => {
    const resolved = relative.startsWith('@/') ? path.resolve('src', relative.slice(2)) : path.resolve(path.dirname(file), relative)
    return relative.endsWith('.json') ? JSON.parse(fs.readFileSync(resolved, 'utf8')) : load(resolved + '.ts')
  })
  return unit.exports
}
const { LOUAGE_WAVE, LOUAGE_WAVE_REVIEW } = load('src/lib/louage-delivery.ts')
const { LOUAGE_STATIONS, LOUAGE_STATION_CATALOG, LOUAGE_MAP_STATIONS } = load('src/lib/louage-reference.ts')
const raw = JSON.parse(fs.readFileSync('src/data/louages/stations-wave-2026-11-20.json', 'utf8'))
const previous = JSON.parse(fs.readFileSync('src/data/louages/stations-wave-2026-11-19.json', 'utf8'))
const oldSpatial = JSON.parse(fs.readFileSync('src/data/louages/stations-wave-2026-11-19-spatial.json', 'utf8'))
assert.equal(raw.supersedes, previous.id)
assert.equal(raw.declaredSourceDate, '2026-11-19')
assert.equal(previous.receivedOn, '2026-11-19')
assert.equal(oldSpatial.stations.find(row => row.id === 'ST-017').candidates.find(area => area.level === 'governorate').name, 'Tunis', 'Prior spatial check remains unchanged')
assert.deepEqual(raw.stations.filter(row => { const old = previous.stations.find(value => value.id === row.id); return row.lat !== old.lat || row.lng !== old.lng }).map(row => row.id), ['ST-009','ST-016','ST-017','ST-019','ST-021','ST-022','ST-024','ST-026'])
assert.equal(raw.stations.length, 26)
assert.equal(LOUAGE_STATION_CATALOG.length, 31)
assert.equal(new Set(LOUAGE_STATION_CATALOG.map(row => row.id)).size, 31)
assert.equal(LOUAGE_STATIONS.length, 5)
for (const source of raw.stations) {
  const row = LOUAGE_STATION_CATALOG.find(row => row.id === source.id)
  assert.equal(row.lat, source.lat); assert.equal(row.lng, source.lng)
  assert.equal(row.governorate, source.governorate); assert.equal(row.delegation, source.delegation)
  assert.equal(row.setting, source.setting)
  assert.equal(row.receivedOn, '2026-11-20')
  assert.equal(row.sourceDate, '2026-11-19')
}
const expectedReview = ['ST-009','ST-016','ST-017','ST-021','ST-025']
const review = LOUAGE_WAVE_REVIEW.filter(row => !row.mapEligible)
assert.deepEqual(review.map(row => row.station.id), expectedReview)
assert.equal(LOUAGE_MAP_STATIONS.length, 26)
assert.equal(LOUAGE_WAVE_REVIEW.filter(row => row.mapEligible).length, 21)
for (const id of expectedReview) assert(!LOUAGE_MAP_STATIONS.some(row => row.id === id), `${id} must be excluded from map`)
assert(LOUAGE_MAP_STATIONS.some(row => row.id === 'ST-012' && row.setting === 'RURAL'))
assert(LOUAGE_MAP_STATIONS.some(row => row.id === 'ST-020'), 'Controlled Monastir spelling alias is supported')
assert(LOUAGE_MAP_STATIONS.some(row => row.id === 'ST-023'), 'Controlled Ouslatia spelling alias is supported')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-017').governorate, 'Tataouine')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-016').delegation, 'Béja Nord')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-009').delegation, 'Remada')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-021').delegation, 'Douz Nord')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-025').delegation, 'Gabès Ville')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-024').mapEligible, true)
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-003').mapEligible, true, 'Jerba / Djerba is an explicit spelling alias, not a geographic correction')
assert.equal(LOUAGE_WAVE_REVIEW.find(row => row.station.id === 'ST-013').mapEligible, true)
assert.equal(LOUAGE_WAVE.receivedOn, raw.receivedOn)
console.log(JSON.stringify({ received: 26, coherentWithReference: 21, reviewOutsideMap: 5, catalog: 31, map: 26, checks: 'Revision applied by stable ID, prior delivery retained, source and receipt dates distinct, rural setting preserved, remaining administrative conflicts excluded from map.' }))
