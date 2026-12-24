/* eslint-disable @typescript-eslint/no-require-imports -- Node regression checks load TypeScript sources directly. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { parseEnv } = require('node:util')
const { randomUUID } = require('node:crypto')
const ts = require('typescript')
const { PrismaClient } = require('@prisma/client')

require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, file)

const { radarDraftKey, readChecklist, readFranchiseProgress } = require('../src/lib/radar/draft-storage.ts')
const { createTenantClient } = require('../src/lib/tenant/prisma-scope.ts')
let checks = 0
function check(value, message) { assert.ok(value, message); checks++ }


async function run() {

  const actor = { id: 'user-a', tenantId: 'tenant-a', role: 'ADMIN' }
  const key = radarDraftKey(actor, 'agil', 'feasibility', 'Tunis')
  check(key !== radarDraftKey({ ...actor, tenantId: 'tenant-b' }, 'agil', 'feasibility', 'Tunis'), 'Tenant drafts separated')
  check(key !== radarDraftKey({ ...actor, id: 'user-b' }, 'agil', 'feasibility', 'Tunis'), 'User drafts separated')
  check(key !== radarDraftKey(actor, 'agil', 'feasibility', 'Sfax'), 'Governorate drafts separated')
  check(key !== radarDraftKey(actor, 'agil', 'franchise-kit'), 'Draft purposes separated')
  check(key === radarDraftKey(actor, 'shell', 'feasibility', 'Tunis'), 'UI brand cannot override signed tenant')
  check(radarDraftKey(null, 'agil', 'franchise-kit') === null, 'Anonymous drafts disabled')
  check(radarDraftKey({ ...actor, tenantId: null }, 'agil', 'franchise-kit') === null, 'Missing tenant disabled')
  const admin = { ...actor, tenantId: null, role: 'SUPER_ADMIN' }
  check(radarDraftKey(admin, 'agil', 'franchise-kit') !== radarDraftKey(admin, 'shell', 'franchise-kit'), 'Platform administrator contexts separated')
  check(Object.keys(readChecklist({ a: { statut: 'CONFORME', note: 'Vu' }, b: { statut: 'INVALID', note: '' }, c: null })).join() === 'a', 'Malformed checklist entries discarded')
  check(Object.keys(readFranchiseProgress({ a: true, b: 'true', c: false })).join() === 'a,c', 'Only boolean kit entries accepted')
  check(Object.keys(readChecklist([])).length === 0 && Object.keys(readFranchiseProgress(null)).length === 0, 'Invalid stored containers safely reset')

  const settings = { ...process.env }
  for (const file of ['.env', '.env.local']) if (fs.existsSync(file)) Object.assign(settings, parseEnv(fs.readFileSync(file, 'utf8')))
  const base = new PrismaClient({ datasourceUrl: settings.DATABASE_URL, log: [] })
  let scope = { role: 'SUPER_ADMIN' }
  const client = createTenantClient(base, async () => scope)
  const rollback = new Error('ROLLBACK_REGRESSION_FIXTURES')
  try {
    const brands = await base.brand.findMany({ where: { isIndependents: false }, take: 2 })
    check(brands.length === 2, 'Two existing tenants available')
    const [a, b] = brands
    try {
      await client.$transaction(async tx => {
        const token = randomUUID()
        const makeHub = tenantId => tx.mobilityHub.create({ data: { tenantId, code: `QA-${token}`, name: 'QA rollback',
          gouvernorat: 'Tunis', address: 'Test', lat: 36.8, lng: 10.18, type: 'MULTISERVICE' } })
        const hubA = await makeHub(a.id)
        const hubB = await makeHub(b.id)
        const vehicleA = await tx.hubVehicle.create({ data: { tenantId: a.id, hubId: hubA.id, plate: token,
          brand: 'QA', model: 'QA', type: 'BERLINE', clientName: 'QA', clientPhone: '', segment: 'NOUVEAU' } })
        const vehicleB = await tx.hubVehicle.create({ data: { tenantId: b.id, hubId: hubB.id, plate: token,
          brand: 'QA', model: 'QA', type: 'BERLINE', clientName: 'QA', clientPhone: '', segment: 'NOUVEAU' } })
        const makeConversion = (tenantId, hubId, vehicleId = null) => tx.hubConversion.create({ data: {
          tenantId, hubId, vehicleId, source: 'BORNE_DIGITALE', stage: 'VISITE',
        } })
        const own = await makeConversion(a.id, hubA.id, vehicleA.id)
        const emptyVehicle = await makeConversion(a.id, hubA.id)
        const foreign = await makeConversion(b.id, hubB.id)
        const wrongHub = await makeConversion(a.id, hubB.id)
        const wrongVehicle = await makeConversion(a.id, hubA.id, vehicleB.id)
        await tx.hubService.create({ data: { tenantId: a.id, hubId: hubA.id, category: 'LAVAGE', name: 'QA own' } })
        await tx.hubService.create({ data: { tenantId: b.id, hubId: hubA.id, category: 'LAVAGE', name: 'QA foreign' } })
        scope = { role: 'ADMIN', userId: 'qa', tenantId: a.id, brandSlug: a.slug }
        const where = { id: { in: [own.id, emptyVehicle.id, foreign.id, wrongHub.id, wrongVehicle.id] } }
        const required = await tx.hubConversion.findMany({ where, select: { id: true, hub: { select: { code: true } } } })
        check(required.length === 3 && !required.some(row => row.id === wrongHub.id || row.id === foreign.id), 'Required relation supports select and excludes foreign parent')
        const optional = await tx.hubConversion.findMany({ where, select: { id: true, hub: true, vehicle: true } })
        check(optional.length === 2 && optional.some(row => row.id === emptyVehicle.id && row.vehicle === null), 'Optional relation preserves null and blocks foreign vehicle')
        const deep = await tx.hubConversion.findMany({ where, include: { vehicle: { include: { hub: true } }, hub: true } })
        check(deep.length === 2 && deep.find(row => row.id === own.id).vehicle.hub.id === hubA.id, 'Deep includes retain tenant isolation')
        const list = await tx.mobilityHub.findUnique({ where: { id: hubA.id }, include: { services: true, _count: { select: { services: true } } } })
        check(list.services.length === 1 && list._count.services === 1, 'Relation list and filtered count stay isolated')
        const unique = await tx.hubConversion.findUnique({ where: { id: own.id }, include: { hub: true } })
        check(unique.hub.id === hubA.id, 'Unique lookup accepts parent guard')
        check(await tx.hubConversion.findUnique({ where: { id: wrongHub.id }, include: { hub: true } }) === null, 'Corrupted cross-tenant unique relation denied')
        scope = { ...scope, tenantId: b.id, brandSlug: b.slug }
        const second = await tx.hubConversion.findMany({ where, include: { hub: true } })
        check(second.length === 1 && second[0].id === foreign.id, 'Second tenant sees own conversions only')
        scope = null
        check((await tx.hubConversion.findMany({ where, include: { hub: true } })).length === 0, 'Missing session exposes no private relations')
        throw rollback
      }, { timeout: 30000 })
    } catch (error) { if (error !== rollback) throw error }
    check(await base.mobilityHub.count({ where: { name: 'QA rollback', code: { startsWith: 'QA-' } } }) === 0, 'All database fixtures rolled back')
    console.log(`${checks} tenant correction checks passed`)
  } finally { await base.$disconnect() }
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
