/* eslint-disable @typescript-eslint/no-require-imports -- Exercise production spatial helpers and the tenant-aware route. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const { parseEnv } = require('node:util')
const ts = require('typescript')
const { PrismaClient } = require('@prisma/client')

require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, file)
const { shadowNeighbours, shadowObservationMatches, shadowDistanceLabel } = require('../src/lib/shadow-v2/proximity.ts')
const { haversineKm } = require('../src/lib/geo.ts')
const { tileRoadReferences, stationsOnRoad, roadMapLayers } = require('../src/lib/road-map.ts')
let checks = 0
function check(value, message) { assert.ok(value, message); checks++ }
check(tileRoadReferences('RN 3 طو;RN10;GP1;RN3').join() === 'RN3,RN10,GP1', 'Road references normalize spacing and Arabic suffixes without equating GP and RN')
check(tileRoadReferences('RN3bis;RN01;01/19;A-1;RN3.2').length === 0, 'Ambiguous references and runway numbers are not guessed')
const linkedStations = [{ id: 'rn1', roadLinks: [{ code: 'RN1', relation: 'ON_AXIS' }] }, { id: 'rn10', roadLinks: [{ code: 'RN10', relation: 'NEARBY' }] }, { id: 'legacy' }]
check(stationsOnRoad(linkedStations, 'RN1').map(row => row.id).join() === 'rn1', 'RN1 selection excludes RN10 and unrated legacy links')
check(stationsOnRoad(linkedStations, null) === linkedStations, 'Clearing road selection restores the supplied catalogue')
const roadLayers = roadMapLayers({ enabled: true, selected: 'RN1', references: ['RN1'], index: { references: { RN1: { aliases: ['RN1;RR33'], bounds: [9, 33, 10, 36] } } } })
check(roadLayers.every(layer => layer.filter.includes('all') && (layer.source === 'road-network' || layer['source-layer'] === 'roads')), 'Road highlighting uses source geometry and a road-kind filter')
check(roadLayers[3].filter[2][2][1].join() === 'RN1;RR33', 'Selected road filters use exact observed reference values')

const origin = { id: 'station', lat: 36.8, lng: 10.2 }
const points = [{ id: 'far', lat: 35.8, lng: 10.2 }, { id: 'b', lat: 36.8, lng: 10.201 }, { id: 'a', lat: 36.8, lng: 10.201 }, { id: 'same-position', lat: 36.8, lng: 10.2 }]
const before = JSON.stringify(points)
const close = shadowNeighbours(origin, points, 2)
check(close.map(row => row.item.id).join() === 'same-position,a,b', 'Radius excludes distant points with stable distance ordering')
check(close[0].distanceKm === 0, 'Distinct entities may share coordinates')
check(shadowNeighbours(points[1], [origin], 2).length === 1, 'Station-to-point and point-to-station distances are symmetric')
const boundary = haversineKm(origin.lat, origin.lng, points[1].lat, points[1].lng)
check(shadowNeighbours(origin, [points[1]], boundary).length === 1, 'Exact radius boundary included')
check(shadowNeighbours(origin, [points[1]], boundary - .00001).length === 0, 'Outside radius boundary excluded')
check(shadowNeighbours(origin, points, NaN).length === 0 && shadowNeighbours(origin, points, -1).length === 0, 'Invalid radii rejected')
check(shadowNeighbours(origin, [], 2).length === 0 && JSON.stringify(points) === before, 'Empty results and immutable catalogue')
check(shadowDistanceLabel(.5) === '500 m' && shadowDistanceLabel(2) === '2 km', 'Metres and kilometres labelled explicitly')
const observation = { status: 'VALIDATED', values: { activity: 'ACTIVE', observedAt: new Date(2026, 10, 17, 23, 59, 59).toISOString() } }
check(shadowObservationMatches(observation, 'VALIDATED', 'ACTIVE', '2026-11-17', '2026-11-17'), 'Entire selected calendar day included')
check(!shadowObservationMatches(observation, 'VALIDATED', 'CLOSED', '', ''), 'Activity criterion belongs to the same observation')
check(!shadowObservationMatches(observation, 'DRAFT', 'ACTIVE', '', ''), 'Validation criterion enforced')
check(!shadowObservationMatches(observation, 'ALL', 'ALL', '2026-11-18', ''), 'Start date boundary enforced')
check(!shadowObservationMatches(observation, 'ALL', 'ALL', '', '2026-11-16'), 'End date boundary enforced')

const settings = { ...process.env }
for (const file of ['.env', '.env.local']) if (fs.existsSync(file)) Object.assign(settings, parseEnv(fs.readFileSync(file, 'utf8')))
const base = new PrismaClient({ datasourceUrl: settings.DATABASE_URL, log: [] })
let transaction
let actor
const proxy = new Proxy({}, { get: (_target, key) => typeof transaction?.[key] === 'function' ? transaction[key].bind(transaction) : transaction?.[key] })
const originalLoad = Module._load
Module._load = function(request, parent, ...rest) {
  if (request === '@/lib/db') return { db: proxy, platformDb: proxy }
  if (request === '@/lib/auth') return { getSessionUser: async () => actor }
  if (request.startsWith('@/')) request = path.resolve('src', request.slice(2))
  return originalLoad.call(this, request, parent, ...rest)
}
const route = require('../src/app/api/shadow/v2/stations/route.ts')
const { fullMatrix } = require('../src/lib/tenant/matrix-policy.ts')
function identity(user, brand) {
  return { ...user, brandSlug: brand.slug, brandName: brand.name, matrix: { tenantId: brand.id, enabled: true,
    permissions: fullMatrix(), disabledModules: [], stationScope: { type: 'ALL', gouvernorats: [] }, revision: 'qa' } }
}
async function request(slug = '') {
  const response = await route.GET(new Request('http://localhost:3001/api/shadow/v2/stations' + (slug ? '?brand=' + slug : '')))
  return { status: response.status, data: await response.json() }
}
async function run() {
  const brands = await base.brand.findMany({ where: { isIndependents: false } })
  const users = await base.user.findMany({ where: { active: true, tenantId: { not: null }, role: { not: 'SUPER_ADMIN' } } })
  const a = identity(users[0], brands.find(row => row.id === users[0].tenantId))
  const other = users.find(user => user.tenantId !== a.tenantId)
  const b = identity(other, brands.find(row => row.id === other.tenantId))
  const station = await base.station.findFirstOrThrow({ where: { brandId: a.tenantId } })
  const overlayWhere = { entityType: 'STATION', entityId: station.id, tenantId: { in: [a.tenantId, b.tenantId] } }
  const previous = JSON.stringify(await base.tenantCatalogValue.findMany({ where: overlayWhere, orderBy: { tenantId: 'asc' } }))
  const roadConfigWhere = { entityType: 'ROAD_REFERENCES_CONFIG', tenantId: { in: [a.tenantId, b.tenantId] } }
  const previousRoadConfigs = JSON.stringify(await base.tenantCatalogValue.findMany({ where: roadConfigWhere, orderBy: { tenantId: 'asc' } }))
  const rollback = new Error('ROLLBACK_TERRITORY_QA')
  try {
    await base.$transaction(async tx => {
      transaction = tx
      actor = null
      check((await request()).status === 401, 'Anonymous station network denied')
      actor = { ...a, matrix: { ...a.matrix, permissions: { shadow: ['read'] } } }
      check((await request()).status === 403, 'Shadow access alone does not bypass station permissions')
      actor = { ...a, matrix: { ...a.matrix, permissions: { stations: ['read'] } } }
      check((await request()).status === 403, 'Station access alone does not bypass Shadow permissions')
      for (const [user, name, lat, lng] of [[a, 'QA tenant A', 36.8, 10.2], [b, 'QA tenant B', 34.74, 10.76]]) {
        const roadLinks = [{ code: user === a ? 'RN1' : 'RN9', relation: user === a ? 'ON_AXIS' : 'NEARBY' }]
        const key = { tenantId: user.tenantId, entityType: 'STATION', entityId: station.id }
        await tx.tenantCatalogValue.upsert({ where: { tenantId_entityType_entityId: key },
          create: { ...key, kind: 'OVERRIDE', values: { name, lat, lng, roadLinks } }, update: { values: { name, lat, lng, roadLinks } } })
        const configKey = { tenantId: user.tenantId, entityType: 'ROAD_REFERENCES_CONFIG', entityId: 'default' }
        const values = { references: user === a ? ['RN1', 'RN10'] : ['RN9'] }
        await tx.tenantCatalogValue.upsert({ where: { tenantId_entityType_entityId: configKey }, create: { ...configKey, values }, update: { values } })
      }
      actor = a
      const own = await request(b.brandSlug)
      const ownStation = own.data.stations.find(row => row.id === station.id)
      check(own.status === 200 && own.data.ownBrandSlug === a.brandSlug, 'Signed tenant overrides requested brand')
      check(ownStation.name === 'QA tenant A' && ownStation.lat === 36.8, 'Effective own station attributes and coordinates loaded')
      check(ownStation.roadLinks[0].code === 'RN1' && own.data.roadReferences.join() === 'RN1,RN10', 'First tenant receives its private station-road links and catalogue')
      check(!JSON.stringify(own.data).includes('QA tenant B'), 'Other tenant station overrides stay private')
      check(own.data.stations.every(row => !('traffic' in row) && !('source' in row)), 'Map DTO contains only required station fields')
      actor = b
      const second = await request(a.brandSlug)
      check(second.data.ownBrandSlug === b.brandSlug && second.data.stations.find(row => row.id === station.id).name === 'QA tenant B', 'Second tenant gets its own catalogue')
      check(second.data.stations.find(row => row.id === station.id).roadLinks[0].code === 'RN9' && second.data.roadReferences.join() === 'RN9', 'Second tenant road configuration stays isolated')
      actor = { ...a, matrix: { ...a.matrix, stationScope: { type: 'OWN_NETWORK', gouvernorats: [] } } }
      check((await request()).data.stations.every(row => row.brandSlug === a.brandSlug), 'Matrice own-network scope applied')
      actor = { ...a, matrix: { ...a.matrix, stationScope: { type: 'GOVERNORATS', gouvernorats: ['Tunis'] } } }
      check((await request()).data.stations.every(row => row.gouvernorat === 'Tunis'), 'Matrice territorial scope applied')
      actor = { ...a, role: 'SUPER_ADMIN', tenantId: null, matrix: null }
      const platform = await request(b.brandSlug)
      check(platform.status === 200 && platform.data.stations.find(row => row.id === station.id).name === 'QA tenant B', 'Platform inspection uses the selected tenant overrides')
      check(platform.data.roadReferences.join() === 'RN9', 'Platform road catalogue follows the inspected tenant')
      await tx.tenantCatalogValue.update({ where: { tenantId_entityType_entityId: { tenantId: a.tenantId, entityType: 'STATION', entityId: station.id } }, data: { values: { lat: 0, lng: 0 } } })
      actor = a
      const invalid = await request()
      check(!invalid.data.stations.some(row => row.id === station.id) && invalid.data.omittedPositions >= 1, 'Unusable station positions excluded with explicit count')
      throw rollback
    }, { timeout: 120000 })
  } catch (error) { if (error !== rollback) throw error }
  check(JSON.stringify(await base.tenantCatalogValue.findMany({ where: overlayWhere, orderBy: { tenantId: 'asc' } })) === previous, 'QA overrides and request traces rolled back')
  check(JSON.stringify(await base.tenantCatalogValue.findMany({ where: roadConfigWhere, orderBy: { tenantId: 'asc' } })) === previousRoadConfigs, 'QA road configurations rolled back')
  console.log(`${checks} Shadow territory checks passed, all fixtures rolled back`)
}
run().catch(error => { console.error(error.code || error.stack || error.message); process.exitCode = 1 }).finally(() => base.$disconnect())
