import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import ts from 'typescript'

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const unit = { exports: {} }
  new Function('module', 'exports', 'require', code)(unit, unit.exports, name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name]
    if (name.startsWith('@/lib/territoire/') && !name.endsWith('/referentiel') || name === '@/lib/enseigne-couleurs') return load(path.resolve('src', name.slice(2) + '.ts'))
    if (!name.startsWith('.')) throw Error(`Unexpected import: ${name}`)
    return load(path.resolve(path.dirname(file), name + '.ts'))
  })
  return unit.exports
}
const { territoryRows, filterTerritories, statusMatches, locatableStation, EMPTY_TERRITORY_FILTERS } = load('src/lib/radar-territories.ts')
const station = (id, gov, brand, extra = {}) => ({ id, gouvernorat: gov, brandSlug: brand, status: 'ACTIVE', lat: 36, lng: 10, ...extra })
const stations = [station('1', 'La Manouba', 'agil'), station('2', 'Manouba', 'shell', { status: 'UNKNOWN' }), station('3', 'Kébili', 'agil', { lat: 0, source: { unknownFields: ['status'], fieldVerified: true } }), station('4', 'Kebili', 'ola', { source: { unknownFields: [] } }), station('5', '', 'shell')]
const districts = [{ name: 'Grand Tunis', governorates: ['Manouba'] }, { name: 'Sud', governorates: ['Kébili'] }]
const rows = territoryRows([{ name: 'Manouba' }, { name: 'Kébili', nom: 'Kebili', governorateCode: 'TN-73' }, { name: 'Sousse' }], stations, districts, 'agil')
assert.equal(rows.reduce((total, row) => total + row.stations.length, 0), stations.length, 'No station lost through spelling normalization')
const kebili = rows.find(row => row.key === 'TN-73')
assert.equal(kebili.stations.length, 2)
assert.equal(kebili.active, 1, 'Unknown source status must not become an observed active status')
assert.equal(kebili.unknown, 1)
assert.equal(kebili.located, 1, 'Invalid points retained in counts, excluded from map')
assert.equal(kebili.own, 1)
assert.equal(kebili.name, 'Kebili', 'Le nom affiché est celui de l’enseigne')
// Le code décide : une station livrée « Tunis » mais située à Kébili compte à Kébili.
assert.equal(territoryRows([{ name: 'Tunis' }, { name: 'Kébili' }], [station('9', 'Tunis', 'agil', { governorateCode: 'TN-73' })], [], 'agil').find(row => row.key === 'TN-73').stations.length, 1)
assert.equal(kebili.others, 1)
assert.equal(kebili.district, 'Sud')
assert.equal(kebili.fieldVerified, 1)
assert.equal(rows.find(row => row.key === 'TN-14').stations.length, 2)
assert.equal(rows.find(row => row.name === 'Non renseigné').district, null)
assert.deepEqual(filterTerritories(rows, { ...EMPTY_TERRITORY_FILTERS, search: 'kebili' }).map(row => row.key), ['TN-73'])
assert.deepEqual(filterTerritories(rows, { ...EMPTY_TERRITORY_FILTERS, district: 'Grand Tunis' }).map(row => row.key), ['TN-14'])
assert.deepEqual(filterTerritories(rows, { ...EMPTY_TERRITORY_FILTERS, presence: 'empty' }).map(row => row.key), ['TN-51'])
assert.equal(filterTerritories(rows, { ...EMPTY_TERRITORY_FILTERS, presence: 'absent' }).length, 2)
assert.equal(filterTerritories(rows, { ...EMPTY_TERRITORY_FILTERS, presence: 'own' }).length, 2)
assert.equal(stations.filter(row => statusMatches(row, 'UNKNOWN')).length, 2)
assert.equal(stations.filter(row => statusMatches(row, 'ACTIVE')).length, 3)
assert.equal(stations.filter(row => statusMatches(row, '')).length, stations.length)
assert.equal(locatableStation({ lat: NaN, lng: 10 }), false)
assert.equal(locatableStation({ lat: 6, lng: 10 }), false)
assert.equal(locatableStation({ lat: 35.8, lng: 10.6 }), true)
assert.equal('score' in kebili, false, 'A count must not be turned into an opportunity score')

let actor = { id: 'actor-a', tenantId: 'tenant-a' }
const calls = []
const api = load('src/app/api/radar/territories/route.ts', {
  'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
  '@/lib/db': { db: { governoratStat: { findMany: async () => [] }, brand: { findMany: async () => [{ id: 'b1', slug: 'agil', name: 'Agil', color: '#ffe000', isIndependents: false }] } } },
  '@/lib/auth': { getSessionUser: async () => actor },
  '@/lib/serialize': { serializeStation: station => station },
  '@/lib/tenant/stations': { loadTenantStations: async user => { calls.push(user); return [{ ...stations[0], name: `Private ${user.tenantId}`, brandId: 'b1' }] } },
  '@/lib/tenant/matrix-route-guard': { withMatrix: handler => handler },
  '@/lib/tenant/route-errors': { withTenantErrors: handler => handler },
  '@/lib/territoire/referentiel': { nomsEnseigne: async () => ({ noms: new Map() }) },
})
const first = await api.GET(new Request('http://localhost/api/radar/territories?tenant=tenant-b'))
assert.equal(first.status, 200)
assert.equal(first.headers.get('cache-control'), 'private, no-store')
assert.equal(first.headers.get('vary'), 'Cookie')
assert.equal((await first.json()).stations[0].name, 'Private tenant-a')
assert.equal(calls[0], actor)
actor = { id: 'actor-b', tenantId: 'tenant-b' }
assert.equal((await (await api.GET()).json()).stations[0].name, 'Private tenant-b')
actor = null
assert.equal((await api.GET()).status, 401)
const { matrixRoutePolicy } = load('src/lib/tenant/matrix-routes.ts')
assert.equal(matrixRoutePolicy('/api/radar/territories', 'GET').module, 'radar')
assert.equal(matrixRoutePolicy('/api/radar/territories', 'GET').action, 'read')
console.log('Radar territories: conservation, spelling, source knowledge, geographic filters, display coordinates, session-bound API and permission checks passed.')
