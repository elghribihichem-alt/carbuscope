import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { identifier, literal } from './lib/postgresql-data.mjs'

const arg = name => process.argv[process.argv.indexOf(name) + 1]
const target = arg('--database'), input = arg('--file')
if (!process.argv.includes('--apply') || !process.argv.includes('--database') || !process.argv.includes('--file')) throw new Error('--file, --database et --apply requis ; crée exclusivement une nouvelle base de restauration.')
if (!/^black_baril_restore_[a-z0-9_]{1,40}$/.test(target)) throw new Error('Nom de base de restauration distincte requis.')
const root = process.cwd(), archive = path.resolve(input), folder = path.resolve('db/backups')
if (!archive.startsWith(folder + path.sep) || !archive.endsWith('.dump') || !fs.existsSync(archive)) throw new Error('Archive .dump existante dans db/backups requise.')
if (!process.env.PGPASSWORD) throw new Error('Connexion administrateur requise dans l’environnement du processus.')
const current = JSON.parse(fs.readFileSync('local-recovery/postgresql-current.json', 'utf8'))
const config = JSON.parse(fs.readFileSync(path.join(current.runDir, 'connection.json'), 'utf8'))
const bin = process.env.PG_BIN_DIR ?? 'C:/Program Files/PostgreSQL/18/bin'
function run(tool, args) {
  const result = spawnSync(path.join(bin, tool + '.exe'), args, { cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, PGCLIENTENCODING: 'UTF8' }, maxBuffer: 10 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new Error(result.stderr || 'Restauration interrompue ; consulter la nouvelle base sans basculer l’application.')
  return result.stdout
}
const connection = ['-w', '-h', config.host, '-p', String(config.port), '-U', 'postgres']
const psql = (database, sql) => run('psql', ['-X', ...connection, '-d', database, '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql])
const contents=run('pg_restore', ['--list', archive])
if (psql('postgres', `SELECT datname FROM pg_database WHERE datname=${literal(target)}`).trim()) throw new Error('La cible existe déjà ; aucun écrasement ni nettoyage automatique.')
psql('postgres', `CREATE DATABASE ${identifier(target)} OWNER ${identifier(config.owner)} TEMPLATE template0 ENCODING 'UTF8'`)
// Extensions require an administrator on Windows. Restore application objects
// under their normal owner after preinstalling PostGIS and omitting its TOC metadata.
const spatial=/\bEXTENSION - postgis\b/.test(contents)
let restoreList=[]
if(spatial){
 psql(target,`CREATE EXTENSION IF NOT EXISTS postgis; GRANT INSERT,UPDATE,DELETE ON spatial_ref_sys TO ${identifier(config.owner)}`)
 const toc=path.resolve('local-recovery',target+'-toc.list')
 fs.writeFileSync(toc,contents.split(/\r?\n/).filter(line=>! /\b(?:EXTENSION - postgis|COMMENT - EXTENSION postgis)\b/.test(line)).join('\n'))
 restoreList=['--use-list',toc]
}
run('pg_restore', [...connection, '-d', target, '--role', config.owner, '--no-owner', '--no-acl', '--exit-on-error', '--single-transaction',...restoreList, archive])
psql(target, `REVOKE ALL ON DATABASE ${identifier(target)} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${identifier(target)} TO ${identifier(config.app)};
REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ${identifier(config.app)};
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${identifier(config.app)};
REVOKE INSERT,UPDATE,DELETE ON "_prisma_migrations" FROM ${identifier(config.app)};
REVOKE UPDATE,DELETE,TRUNCATE ON "TenantDataAudit" FROM ${identifier(config.app)};`)
if(spatial)psql(target,`REVOKE INSERT,UPDATE,DELETE ON spatial_ref_sys FROM ${identifier(config.owner)},${identifier(config.app)};`)
const appUrl = `postgresql://${config.app}:${config.appPassword}@${config.host}:${config.port}/${target}?schema=public&connection_limit=5&pool_timeout=30`
const ownerUrl = `postgresql://${config.owner}:${config.ownerPassword}@${config.host}:${config.port}/${target}?schema=public`
fs.writeFileSync('local-recovery/postgresql-restore-current.json', JSON.stringify({ database: target, archive, appUrl, ownerUrl }, null, 2), { mode: 0o600 })
console.log(JSON.stringify({ ok: true, restoredDatabase: target, applicationUnchanged: true, archive: path.basename(archive) }))
