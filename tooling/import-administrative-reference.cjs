const fs = require('node:fs')
const {parseEnv} = require('node:util')
const {createHash, randomUUID} = require('node:crypto')
const assert = require('node:assert/strict')
const {PrismaClient} = require('@prisma/client')

const settings = {...process.env}
for (const file of ['.env', '.env.local']) {
  if (fs.existsSync(file)) Object.assign(settings, parseEnv(fs.readFileSync(file, 'utf8')))
}
const migrationName = '20261113_administrative_reference'
const migration = fs.readFileSync(`prisma/migrations/${migrationName}/migration.sql`, 'utf8')
const checksum = createHash('sha256').update(migration).digest('hex')
const report = JSON.parse(fs.readFileSync('data/administrative/normalization-report.json', 'utf8'))
const files = ['tunisia-governorates', 'tunisia-delegations'].map(name => fs.readFileSync(`data/administrative/${name}.geojson`, 'utf8'))
const version = createHash('sha256').update(JSON.stringify({files, report})).digest('hex')
const collections = files.map(value => JSON.parse(value))
assert.equal(collections[0].features.length, 24)
assert.equal(collections[1].features.length, 279)
const areas = collections.flatMap((collection, index) => collection.features.map(feature => {
  const p = feature.properties
  assert.equal(feature.geometry.type, 'MultiPolygon')
  assert.equal(feature.id, index ? p['Code Délégation'] : p['Code Gouvernorat'])
  return {
    code: feature.id,
    level: index ? 'delegation' : 'governorate',
    parent: index ? p['Code Gouvernorat'] : null,
    name: p[index ? 'Délégation FR' : 'Gouvernorat FR'],
    nameAr: p[index ? 'Délégation AR' : 'Gouvernorat AR'],
    properties: p,
    geometry: feature.geometry,
  }
}))
assert.equal(new Set(areas.map(area => area.code)).size, 303)
const db = new PrismaClient({datasourceUrl: settings.DIRECT_DATABASE_URL || settings.DATABASE_URL, log: []})

async function run() {
  const applicationRole = decodeURIComponent(new URL(settings.DATABASE_URL).username)
  const result = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261113, 1)`
    const applied = await tx.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${migrationName} AND finished_at IS NOT NULL`
    if (applied.length) assert.equal(applied[0].checksum, checksum)
    else {
      for (const statement of migration.split(';').map(value => value.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement)
      const role = '"' + applicationRole.replaceAll('"', '""') + '"'
      await tx.$executeRawUnsafe(`GRANT SELECT ON "AdministrativeDataset", "AdministrativeArea" TO ${role}`)
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${migrationName},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
    }
    const existing = await tx.$queryRaw`SELECT id FROM "AdministrativeDataset" WHERE id=${version}`
    if (!existing.length) {
      await tx.$executeRaw`INSERT INTO "AdministrativeDataset" (id,source,"receivedOn",normalization) VALUES (${version},${report.source},${report.receivedOn}::date,${JSON.stringify(report)}::jsonb)`
      for (const level of ['governorate', 'delegation']) {
        const payload = JSON.stringify(areas.filter(area => area.level === level))
        await tx.$executeRaw`INSERT INTO "AdministrativeArea" ("datasetId",code,level,"parentCode",name,"nameAr",properties,geometry)
          SELECT ${version},code,level,parent,name,"nameAr",properties,ST_SetSRID(ST_GeomFromGeoJSON(geometry::text),4326)
          FROM jsonb_to_recordset(${payload}::jsonb) AS area(code text,level text,parent text,name text,"nameAr" text,properties jsonb,geometry jsonb)`
      }
    }
    const counts = await tx.$queryRaw`SELECT level,count(*)::int AS count FROM "AdministrativeArea" WHERE "datasetId"=${version} GROUP BY level`
    assert.equal(counts.find(row => row.level === 'governorate')?.count, 24)
    assert.equal(counts.find(row => row.level === 'delegation')?.count, 279)
    const invalidParents = await tx.$queryRaw`SELECT a.code FROM "AdministrativeArea" a JOIN "AdministrativeArea" p ON p."datasetId"=a."datasetId" AND p.code=a."parentCode" WHERE a."datasetId"=${version} AND p.level<>'governorate'`
    assert.equal(invalidParents.length, 0)
    await tx.$executeRaw`UPDATE "AdministrativeDataset" SET active=FALSE WHERE active AND id<>${version}`
    await tx.$executeRaw`UPDATE "AdministrativeDataset" SET active=TRUE WHERE id=${version}`
    return {version, alreadyImported: existing.length > 0, governorates: 24, delegations: 279}
  }, {timeout: 60000, maxWait: 15000})
  fs.mkdirSync('local-recovery', {recursive: true})
  fs.writeFileSync('local-recovery/administrative-import.json', JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
}
run().catch(error => { console.error(error.code || error.name || 'Import failed'); process.exitCode = 1 }).finally(() => db.$disconnect())
