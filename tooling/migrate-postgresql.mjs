import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Prisma } from '@prisma/client'
import { columns, fingerprint, identifier, literal, orderedModels, postgresRowsQuery, sourceRow, sqlValue } from './lib/postgresql-data.mjs'

// One-time local migration. Never resets SQLite, overwrites an existing target,
// or imports demo seeds. Administrator password is inherited for this process only.
if (!process.argv.includes('--apply')) {
  console.log('Plan : copie SQLite cohérente, nouvelle base PostgreSQL locale, transfert des identifiants et contrôle intégral avant bascule. --apply requis.')
  process.exit(0)
}
if (!process.env.PGPASSWORD) throw new Error('Mot de passe administrateur PostgreSQL requis dans l’environnement du processus.')
const root = process.cwd()
const bin = process.env.PG_BIN_DIR ?? 'C:/Program Files/PostgreSQL/18/bin'
const target = 'black_baril', owner = 'black_baril_owner', app = 'black_baril_app'
const runDir = path.resolve(root, 'local-recovery', 'postgresql-' + Date.now())
fs.mkdirSync(runDir, { recursive: true })
const config = {
  database: target, owner, app, host: '127.0.0.1', port: 5432,
  ownerPassword: randomBytes(24).toString('hex'), appPassword: randomBytes(24).toString('hex'),
}
const url = (user, password) => `postgresql://${user}:${password}@127.0.0.1:5432/${target}?schema=public&connection_limit=5&pool_timeout=30`
const appUrl = url(app, config.appPassword), ownerUrl = url(owner, config.ownerPassword)
fs.writeFileSync(path.join(runDir, 'connection.json'), JSON.stringify(config, null, 2), { mode: 0o600 })
const hide = message => [process.env.PGPASSWORD, config.ownerPassword, config.appPassword].reduce((text, secret) => text.replaceAll(secret, '[masqué]'), String(message))
function command(executable, args, env = {}) {
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, PGCLIENTENCODING: 'UTF8', ...env } })
  if (result.error || result.status !== 0) throw new Error(hide(result.stderr || result.error?.message || `Commande échouée (${result.status}).`))
  return result.stdout
}
const psql = (database, args) => command(path.join(bin, 'psql.exe'), ['-X', '-w', '-h', config.host, '-p', '5432', '-U', 'postgres', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args])
const prisma = args => command(process.execPath, ['node_modules/prisma/build/index.js', ...args], { DATABASE_URL: appUrl, DIRECT_DATABASE_URL: ownerUrl })
const report = { ok: false, phase: 'preflight', database: target, runDir, sourceBackup: path.join(runDir, 'source.db'), tables: {} }
let source
try {
  if (psql('postgres', ['-At', '-c', `SELECT datname FROM pg_database WHERE datname=${literal(target)};`]).trim()) throw new Error('La base cible existe déjà : aucun écrasement autorisé par cet outil.')
  if (psql('postgres', ['-At', '-c', `SELECT rolname FROM pg_roles WHERE rolname IN (${literal(app)},${literal(owner)});`]).trim()) throw new Error('Un rôle cible existe déjà : inspection requise avant reprise.')
  source = new DatabaseSync(path.join(root, 'db/custom.db'))
  if (source.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Relations SQLite incohérentes avant migration.')
  source.exec(`VACUUM INTO ${literal(report.sourceBackup.replaceAll('\\', '/'))}`)
  source.close()
  source = new DatabaseSync(report.sourceBackup, { readOnly: true })
  const models = orderedModels(Prisma.dmmf.datamodel.models)
  const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%'").all().map(row => row.name)
  const unknown = tables.filter(name => !models.some(model => (model.dbName ?? model.name) === name))
  if (unknown.length) throw new Error('Tables SQLite hors schéma à examiner : ' + unknown.join(', '))
  for (const file of ['.env', '.env.local', 'prisma/schema.prisma']) if (fs.existsSync(file)) fs.copyFileSync(file, path.join(runDir, file.replaceAll('/', '-')))
  let schema = fs.readFileSync('prisma/schema.prisma', 'utf8').replace('provider = "sqlite"', 'provider = "postgresql"')
  schema = schema.replace('url      = env("DATABASE_URL")', 'url      = env("DATABASE_URL")\n  directUrl = env("DIRECT_DATABASE_URL")')
  const tempSchema = path.join(runDir, 'schema.prisma')
  fs.writeFileSync(tempSchema, schema)
  console.log('Copie cohérente créée ; génération du schéma PostgreSQL.')
  report.phase = 'schema'
  let ddl = prisma(['migrate', 'diff', '--from-empty', '--to-schema-datamodel', tempSchema, '--script'])
  // Additional legacy unique indexes for quarantined, unassigned records.
  for (const table of tables) {
    for (const index of source.prepare(`PRAGMA index_list(${identifier(table)})`).all().filter(index => index.unique && index.partial && index.name.includes('_unassigned_'))) {
      const fields = source.prepare(`PRAGMA index_info(${identifier(index.name)})`).all().map(field => identifier(field.name))
      ddl += `\nCREATE UNIQUE INDEX ${identifier(index.name)} ON ${identifier(table)} (${fields.join(',')}) WHERE "tenantId" IS NULL;\n`
    }
  }
  ddl += `
CREATE FUNCTION black_baril_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Tenant audit is append-only'; END; $$;
CREATE TRIGGER "TenantDataAudit_no_change" BEFORE UPDATE OR DELETE ON "TenantDataAudit" FOR EACH ROW EXECUTE FUNCTION black_baril_audit_append_only();
CREATE TRIGGER "TenantDataAudit_no_truncate" BEFORE TRUNCATE ON "TenantDataAudit" FOR EACH STATEMENT EXECUTE FUNCTION black_baril_audit_append_only();
`
  const migrationDir = 'prisma/migrations/20261020_postgresql_baseline'
  fs.mkdirSync(migrationDir, { recursive: true })
  fs.writeFileSync(path.join(migrationDir, 'migration.sql'), ddl)
  fs.writeFileSync('prisma/migrations/migration_lock.toml', 'provider = "postgresql"\n')
  const statements = ['SET standard_conforming_strings=on;', `SET ROLE ${identifier(owner)};`, ddl]
  for (const model of models) {
    const rows = source.prepare(`SELECT * FROM ${identifier(model.dbName ?? model.name)}`).all()
    report.tables[model.name] = { count: rows.length, fingerprint: fingerprint(rows.map(row => sourceRow(model, row))) }
    for (let offset = 0; offset < rows.length; offset += 100) {
      const fields = columns(model)
      const values = rows.slice(offset, offset + 100).map(row => '(' + fields.map(field => sqlValue(field, row[field.dbName ?? field.name])).join(',') + ')')
      statements.push(`INSERT INTO ${identifier(model.dbName ?? model.name)} (${fields.map(field => identifier(field.dbName ?? field.name)).join(',')}) VALUES ${values.join(',')};`)
    }
  }
  statements.push(`REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ${identifier(app)};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${identifier(app)};
REVOKE UPDATE, DELETE, TRUNCATE ON "TenantDataAudit" FROM ${identifier(app)};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${identifier(app)};
RESET ROLE;`)
  const transfer = path.join(runDir, 'transfer.sql')
  fs.writeFileSync(transfer, statements.join('\n'))
  report.phase = 'create-target'
  const bootstrap = path.join(runDir, 'bootstrap.sql')
  fs.writeFileSync(bootstrap, `CREATE ROLE ${identifier(owner)} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD ${literal(config.ownerPassword)};
CREATE ROLE ${identifier(app)} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD ${literal(config.appPassword)};
CREATE DATABASE ${identifier(target)} OWNER ${identifier(owner)} TEMPLATE template0 ENCODING 'UTF8';
REVOKE ALL ON DATABASE ${identifier(target)} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${identifier(target)} TO ${identifier(app)};\n`, { mode: 0o600 })
  psql('postgres', ['-q', '-f', bootstrap])
  report.phase = 'transfer'
  console.log(`Transfert transactionnel de ${models.length} tables vers la nouvelle base.`)
  psql(target, ['-q', '--single-transaction', '-f', transfer])
  report.phase = 'verify'
  const verifyFile = path.join(runDir, 'verify.sql')
  fs.writeFileSync(verifyFile, models.map(postgresRowsQuery).join('\n'))
  const results = psql(target, ['-At', '-f', verifyFile]).trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
  if (results.length !== models.length) throw new Error('Nombre de tables vérifiées incomplet.')
  for (const result of results) {
    const expected = report.tables[result.table]
    if (result.rows.length !== expected.count || fingerprint(result.rows) !== expected.fingerprint) throw new Error('Empreinte différente après transfert : ' + result.table)
    expected.verified = true
  }
  if (psql(target, ['-At', '-c', "SELECT count(*) FROM pg_constraint WHERE contype='f' AND NOT convalidated;"]).trim() !== '0') throw new Error('Clés étrangères non validées.')
  console.log('Toutes les lignes sont identiques, dates et JSON compris ; préparation de la bascule.')
  report.phase = 'cutover'
  fs.writeFileSync('prisma/schema.prisma', schema)
  function setEnv(file, entries) {
    let content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    for (const [key, value] of Object.entries(entries)) {
      content = content.replace(new RegExp('^\\s*' + key + '\\s*=.*(?:\\r?\\n|$)', 'gm'), '')
      content = content.trimEnd() + '\n' + key + '=' + JSON.stringify(value) + '\n'
    }
    fs.writeFileSync(file, content, { mode: 0o600 })
  }
  // .env may already be tracked in an older clone: never write credentials there.
  setEnv('.env', { DATABASE_URL: url(app, 'CHANGE_ME'), DIRECT_DATABASE_URL: url(owner, 'CHANGE_ME') })
  setEnv('.env.local', { DATABASE_URL: appUrl, DIRECT_DATABASE_URL: ownerUrl, PG_BIN_DIR: bin.replaceAll('\\', '/') })
  prisma(['generate'])
  prisma(['migrate', 'resolve', '--applied', '20261020_postgresql_baseline'])
  psql(target, ['-q', '-c', `GRANT SELECT ON "_prisma_migrations" TO ${identifier(app)};`])
  report.migrationStatus = prisma(['migrate', 'status']).includes('up to date')
  if (!report.migrationStatus) throw new Error('État des migrations à vérifier avant démarrage.')
  fs.writeFileSync('local-recovery/postgresql-current.json', JSON.stringify({ runDir, database: target }, null, 2))
  report.ok = true
  report.phase = 'complete'
  console.log(JSON.stringify({ ok: true, database: target, tables: models.length, stations: report.tables.Station.count, sourceBackup: report.sourceBackup, report: path.join(runDir, 'report.json') }))
} catch (error) {
  report.error = hide(error.message)
  console.error(`Migration interrompue à l’étape ${report.phase} : ${report.error}`)
  process.exitCode = 1
} finally {
  source?.close()
  fs.writeFileSync(path.join(runDir, 'report.json'), JSON.stringify(report, null, 2))
}
