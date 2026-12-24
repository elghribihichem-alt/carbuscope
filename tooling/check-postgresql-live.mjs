import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { Prisma, PrismaClient } from '@prisma/client'
import { fingerprint, postgresRowsQuery } from './lib/postgresql-data.mjs'

// Run before reopening the live server: authentication and API audits will then grow normally.
const current = JSON.parse(fs.readFileSync('local-recovery/postgresql-current.json', 'utf8'))
assert.equal(current.database, 'black_baril')
const config = JSON.parse(fs.readFileSync(path.join(current.runDir, 'connection.json'), 'utf8'))
const source = JSON.parse(fs.readFileSync(path.join(current.runDir, 'report.json'), 'utf8'))
const query = path.resolve('local-recovery/postgresql-live-verify.sql')
fs.writeFileSync(query, Prisma.dmmf.datamodel.models.filter(model => model.name !== 'AuditEvent').map(postgresRowsQuery).join('\n'))
const output = spawnSync('C:/Program Files/PostgreSQL/18/bin/psql.exe', ['-X', '-w', '-h', config.host, '-p', String(config.port), '-U', config.app, '-d', current.database, '-v', 'ON_ERROR_STOP=1', '-At', '-f', query], { encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, PGPASSWORD: config.appPassword, PGCLIENTENCODING: 'UTF8' } })
assert.equal(output.status, 0, output.stderr)
const tables = output.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line))
assert.equal(tables.length, Prisma.dmmf.datamodel.models.length - 1)
for (const table of tables) {
  assert.equal(table.rows.length, source.tables[table.table].count, table.table)
  assert.equal(fingerprint(table.rows), source.tables[table.table].fingerprint, table.table)
}
const db = new PrismaClient({ datasourceUrl: `postgresql://${config.app}:${config.appPassword}@${config.host}:${config.port}/${current.database}?schema=public` })
try {
  assert.equal(await db.user.count({ where: { email: { startsWith: 'qa.pg.' } } }), 0)
  assert.equal(await db.auditEvent.count({ where: { kind: 'QA_POSTGRESQL' } }), 0)
  assert.equal(await db.tenantCatalogValue.count({ where: { kind: 'PRIVATE', entityType: 'STATION', values: { path: ['name'], string_starts_with: 'PG privée ' } } }), 0)
  const backups = await db.auditEvent.count({ where: { kind: 'DATABASE_BACKUP' } })
  const count = await db.station.count()
  const report = { ok: true, database: current.database, stations: count, identicalTables: tables.length, auditEventExcludedForBackupJournal: true, backupEvents: backups, qaFixturesAbsent: true }
  fs.writeFileSync('local-recovery/postgresql-live-integrity.json', JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
} finally { await db.$disconnect() }
