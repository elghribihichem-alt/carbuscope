// Focused regression checks for the prototype's directional fleet calculations.
import fs from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import path from 'node:path'
function load(file) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const unit = { exports: {} }
  new Function('module', 'exports', 'require', compiled)(unit, unit.exports, relative => {
    const resolved = relative.startsWith('@/') ? path.resolve('src', relative.slice(2)) : path.resolve(path.dirname(file), relative)
    return relative.endsWith('.json') ? JSON.parse(fs.readFileSync(resolved, 'utf8')) : load(resolved + '.ts')
  })
  return unit.exports
}
const { demoLouageLines, lineMetrics, hourlyShare, aggregateLouages } = load('src/lib/louages.ts')
const { navigationModule, allows } = load('src/lib/tenant/matrix-policy.ts')
const { LOUAGE_STATIONS, groupLouageStations } = load('src/lib/louage-reference.ts')
assert.equal(LOUAGE_STATIONS.length, 5)
assert.equal(new Set(LOUAGE_STATIONS.map(station => station.id)).size, 5)
const stationGroups = groupLouageStations(LOUAGE_STATIONS)
assert.equal(stationGroups.length, 5)
assert.equal(stationGroups.flatMap(group => group.stations).length, 5)
const expectedCoordinates = {
  'GL-BAB-ALIOUA': [36.788956, 10.181800], 'GL-MONCEF-BEY': [36.791483, 10.186917],
  'GL-BAB-SAADOUN': [36.810153, 10.154296], 'GL-SOUSSE': [35.809485, 10.636622], 'GL-KAIROUAN': [35.679157, 10.088357],
}
for (const station of LOUAGE_STATIONS) {
  assert.deepEqual([station.lat, station.lng], expectedCoordinates[station.id])
  assert.equal(station.coordinateStatus, 'SUPPLIED')
}
const coincidentSample = groupLouageStations([LOUAGE_STATIONS[0], { ...LOUAGE_STATIONS[1], lat: LOUAGE_STATIONS[0].lat, lng: LOUAGE_STATIONS[0].lng }])
assert.equal(coincidentSample.length, 1)
assert.equal(coincidentSample[0].stations.length, 2)
assert.equal(LOUAGE_STATIONS.find(station => station.id === 'GL-SOUSSE').lat, 35.809485)
assert.equal(LOUAGE_STATIONS.find(station => station.id === 'GL-KAIROUAN').lng, 10.088357)
const line = demoLouageLines()[0]
assert.equal(line.origin.lat, 36.788956)
assert.equal(demoLouageLines()[1].origin.lat, 35.679157)
const normal = lineMetrics(line, 1, 10, 2)
assert.equal(line.fleet, 86)
assert.equal(normal.outward, 258)
assert.equal(normal.inward, 172)
assert.equal(normal.trips, 430)
assert.equal(normal.km, 32680)
assert.equal(normal.litres, 3268)
assert.equal(normal.cost, 6536)
assert.equal(normal.imbalance, 86)
const eid = lineMetrics(line, 3, 10, 2)
assert.equal(eid.trips, 1290)
assert.equal(eid.litres, normal.litres * 3)
assert.equal(line.fleet, 86)
assert.equal(lineMetrics({ ...line, fleet: 172 }, 1, 10, 2).litres, normal.litres * 2)
assert.equal(lineMetrics({ ...line, fleet: 0 }, 1, 10, 2).litres, 0)
assert.equal(lineMetrics({ ...line, outward: 0, inward: 2 }, 1, 10, 2).trips, 172)
assert.equal(lineMetrics({ ...line, outward: 2, inward: 2 }, 1, 10, 2).imbalance, 0)
for (const fleet of [-1, NaN, Infinity, 1.5]) assert.throws(() => lineMetrics({ ...line, fleet }, 1, 10, 2))
assert.throws(() => lineMetrics(line, 0, 10, 2))
assert.throws(() => lineMetrics(line, 1, NaN, 2))
const shares = Array.from({ length: 24 }, (_, hour) => hourlyShare(hour))
assert(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-12)
assert(Math.abs(shares.reduce((sum, share) => sum + share * normal.trips, 0) - normal.trips) < 1e-9)
// Les louages relèvent du trafic depuis le 13/12/2026.
assert.equal(navigationModule('portail', 'stations', 'louages'), 'traffic')
assert.equal(allows({ enabled: true, isOwner: false, disabledModules: ['calculations'], permissions: { calculations: ['read'] } }, 'calculations'), false)
const reset = demoLouageLines()
reset[0].fleet = 1
assert.equal(demoLouageLines()[0].fleet, 86)
const options = { grouping: 'originGovernorate', measure: 'trips', direction: 'both', multiplier: 1, consumption: 10, price: 2, districts: { 'TN-11': 'District test A', 'TN-41': 'District test B' } }
const grouped = aggregateLouages(demoLouageLines(), options)
assert.equal(grouped.reduce((sum, row) => sum + row.value, 0), 574)
assert.equal(grouped.find(row => row.name === 'Tunis').value, 430)
assert.equal(aggregateLouages([line], { ...options, direction: 'outward' })[0].value, 258)
assert.equal(aggregateLouages([line], { ...options, direction: 'inward' })[0].value, 172)
assert.equal(aggregateLouages([line], { ...options, measure: 'litres' })[0].value, 3268)
assert.equal(aggregateLouages([line], { ...options, grouping: 'originDistrict' })[0].name, 'District test A')
assert.equal(aggregateLouages([line], { ...options, grouping: 'destinationDistrict' })[0].name, 'Non renseigné')
assert.equal(aggregateLouages([line], { ...options, measure: 'fleet', multiplier: 3 })[0].value, 86)
assert.deepEqual(aggregateLouages([], options), [])
for (const row of grouped) assert.equal(row.ROUGE + row.BLEUE + row.JAUNE, row.value)
console.log('PASS — directional trips, fleet, Eid, energy, hourly conservation, invalid inputs, Matrice, isolated demo reset')
