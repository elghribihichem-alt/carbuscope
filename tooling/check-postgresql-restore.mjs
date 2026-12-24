import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { Prisma, PrismaClient } from '@prisma/client'
import { fingerprint, postgresRowsQuery } from './lib/postgresql-data.mjs'

const restore = JSON.parse(fs.readFileSync('local-recovery/postgresql-restore-current.json', 'utf8'))
assert.match(restore.database, /^black_baril_restore_/)
const current = JSON.parse(fs.readFileSync('local-recovery/postgresql-current.json', 'utf8'))
const source = JSON.parse(fs.readFileSync(path.join(current.runDir, 'report.json'), 'utf8'))
const connection = new URL(restore.appUrl)
const query = path.resolve('local-recovery/postgresql-restore-verify.sql')
fs.writeFileSync(query, Prisma.dmmf.datamodel.models.map(postgresRowsQuery).join('\n'))
const result = spawnSync('C:/Program Files/PostgreSQL/18/bin/psql.exe', ['-X', '-w', '-h', connection.hostname, '-p', connection.port, '-U', connection.username, '-d', restore.database, '-v', 'ON_ERROR_STOP=1', '-At', '-f', query], { encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, PGPASSWORD: connection.password, PGCLIENTENCODING: 'UTF8' } })
assert.equal(result.status, 0, result.stderr)
const tables = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line))
assert.equal(tables.length, Prisma.dmmf.datamodel.models.length)
for (const table of tables) {
  assert.equal(table.rows.length, source.tables[table.table].count, table.table)
  assert.equal(fingerprint(table.rows), source.tables[table.table].fingerprint, table.table)
}
const app = new PrismaClient({ datasourceUrl: restore.appUrl }), owner = new PrismaClient({ datasourceUrl: restore.ownerUrl })
try {
  const [{ role, superuser, canCreate }] = await app.$queryRawUnsafe('SELECT current_user AS role, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser, has_schema_privilege(current_user,\'public\',\'CREATE\') AS "canCreate"')
  assert.equal(superuser, false); assert.equal(canCreate, false)
  const event = await app.tenantDataAudit.findFirstOrThrow()
  await assert.rejects(() => app.tenantDataAudit.update({ where: { id: event.id }, data: { action: 'ALTERED' } }))
  await assert.rejects(() => app.tenantDataAudit.delete({ where: { id: event.id } }))
  await assert.rejects(() => owner.tenantDataAudit.update({ where: { id: event.id }, data: { action: 'ALTERED' } }))
  await assert.rejects(() => owner.tenantDataAudit.delete({ where: { id: event.id } }))
  await assert.rejects(() => owner.$executeRawUnsafe('TRUNCATE TABLE "TenantDataAudit"'))
  assert.equal((await app.tenantDataAudit.findUniqueOrThrow({ where: { id: event.id } })).action, event.action)
  const migrations = await app.$queryRawUnsafe('SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL')
  assert.equal(migrations.length, 1)
  const report = { ok: true, database: restore.database, restoredTables: tables.length, identicalFingerprints: true, role, appNotSuperuser: true, schemaCreationRefused: true, auditUpdateDeleteTruncateRefused: true, migrationsPreserved: true }
  fs.writeFileSync('local-recovery/postgresql-restore-integrity.json', JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
} finally { await app.$disconnect(); await owner.$disconnect() }
