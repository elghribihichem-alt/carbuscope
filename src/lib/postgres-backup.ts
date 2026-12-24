import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, lstat, mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Prisma, PrismaClient } from '@prisma/client'

export interface PostgresBackup {
  id: string
  label: string
  kind: 'MANUELLE' | 'AUTOMATIQUE'
  scope: 'COMPLETE'
  sizeMb: number
  status: 'TERMINEE'
  durationMs: number
  by: string
  createdAt: string
  sha256: string
}

export interface FailedBackup {
  id: string
  kind: PostgresBackup['kind']
  label: string
  scope: 'COMPLETE'
  status: 'ECHEC'
  by: string
  createdAt: string
  durationMs: number
}

export interface RestoreCheck {
  id: string
  createdAt: string
  status: 'VERIFIEE' | 'ECHEC'
  archive: string | null
  durationMs: number
  failure?: string
}

const BACKUP_EVENTS = ['DATABASE_BACKUP', 'DATABASE_BACKUP_FAILED']
const RESTORE_EVENT = 'DATABASE_RESTORE_CHECK'
const WORKER = 'planificateur-postgresql'
const folder = () => path.resolve(/* turbopackIgnore: true */ process.env.BLACK_BARIL_BACKUP_DIR || 'db/backups')
const archiveName = /^black-baril-\d{4}-\d{2}-\d{2}T[0-9Z-]+-[a-f0-9]{8}\.dump$/

async function digest(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

export function postgresConnection(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) throw new Error('Connexion PostgreSQL non configurée.')
  const connection = new URL(databaseUrl)
  if (!['postgresql:', 'postgres:'].includes(connection.protocol)) throw new Error('Une connexion PostgreSQL est requise.')
  return {
    args: ['-w', '-h', connection.hostname, '-p', connection.port || '5432', '-U', decodeURIComponent(connection.username), '-d', decodeURIComponent(connection.pathname.slice(1))],
    password: decodeURIComponent(connection.password),
    sslmode: connection.searchParams.get('sslmode'),
  }
}

export async function runPostgresTool(tool: 'pg_dump' | 'pg_restore' | 'createdb' | 'dropdb' | 'psql', args: string[], databaseUrl?: string, connect = true): Promise<void> {
  const connection = postgresConnection(databaseUrl)
  const executable = process.env.PG_BIN_DIR
    ? path.join(process.env.PG_BIN_DIR, tool + (process.platform === 'win32' ? '.exe' : ''))
    : tool
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, [...(connect ? connection.args : []), ...args], {
      windowsHide: true,
      env: { ...process.env, PGPASSWORD: connection.password, PGCLIENTENCODING: 'UTF8', ...(connection.sslmode ? { PGSSLMODE: connection.sslmode } : {}) },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < 4096) stderr += chunk.toString('utf8') })
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Le délai de l’opération PostgreSQL est dépassé.')) }, 180000)
    child.on('error', () => { clearTimeout(timeout); reject(new Error('Outils PostgreSQL inaccessibles ; vérifier PG_BIN_DIR sur le serveur.')) })
    child.on('close', code => {
      clearTimeout(timeout)
      if (code === 0) resolve()
      else {
        const detail = connection.password ? stderr.replaceAll(connection.password, '[masqué]') : stderr
        console.error(`PostgreSQL ${tool}: ${detail}`)
        reject(new Error(`Échec de ${tool} ; consultez le journal du serveur.`))
      }
    })
  })
}

export async function createPostgresBackup(by: string, databaseUrl?: string, kind: PostgresBackup['kind'] = 'MANUELLE'): Promise<PostgresBackup> {
  const id = randomUUID()
  const createdAt = new Date().toISOString()
  const label = `black-baril-${createdAt.replaceAll(/[:.]/g, '-')}-${id.slice(0, 8)}.dump`
  await mkdir(folder(), { recursive: true, mode: 0o700 })
  const destination = path.join(/* turbopackIgnore: true */ folder(), label)
  const temporary = destination + '.partial'
  const start = performance.now()
  try {
    await runPostgresTool('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', temporary], databaseUrl)
    if (process.platform !== 'win32') await chmod(temporary, 0o600)
    await runPostgresTool('pg_restore', ['--list', temporary], databaseUrl, false)
    const sha256 = await digest(temporary)
    const size = (await stat(temporary)).size
    await rename(temporary, destination)
    return { id, label, kind, scope: 'COMPLETE', sizeMb: size / 1024 / 1024, status: 'TERMINEE', durationMs: Math.round(performance.now() - start), by, createdAt, sha256 }
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

type Event = { id: string; kind: string; message: string; actor: string; createdAt: Date }
function fromBackupEvent(event: Event): PostgresBackup | FailedBackup | null {
  try {
    const run = JSON.parse(event.message) as PostgresBackup | FailedBackup
    if (run.id === event.id && (run.kind === 'AUTOMATIQUE' || run.kind === 'MANUELLE') &&
      (run.status === 'ECHEC' || (run.status === 'TERMINEE' && archiveName.test(run.label) && Number.isFinite(run.sizeMb)))) return run
  } catch {}
  if (event.kind !== 'DATABASE_BACKUP_FAILED') return null
  return { id: event.id, label: 'Sauvegarde manuelle', kind: 'MANUELLE', scope: 'COMPLETE', status: 'ECHEC', by: event.actor, createdAt: event.createdAt.toISOString(), durationMs: 0 }
}

async function availableBackup(run: PostgresBackup) {
  const file = path.join(/* turbopackIgnore: true */ folder(), run.label)
  const entry = await lstat(file).catch(() => null)
  return !!entry?.isFile() && entry.size === Math.round(run.sizeMb * 1024 * 1024)
}

export async function readPostgresOperations(db: PrismaClient) {
  const [events, automaticEvent, restoreEvent] = await Promise.all([
    db.auditEvent.findMany({ where: { kind: { in: BACKUP_EVENTS } }, orderBy: { createdAt: 'desc' }, take: 100 }),
    db.auditEvent.findFirst({
      where: { kind: { in: BACKUP_EVENTS }, message: { contains: '"kind":"AUTOMATIQUE"' } },
      orderBy: { createdAt: 'desc' },
    }),
    db.auditEvent.findFirst({ where: { kind: RESTORE_EVENT }, orderBy: { createdAt: 'desc' } }),
  ])
  const records = events.map(fromBackupEvent).filter(run => run !== null)
  const sauvegardes = await Promise.all(records.map(async run => ({
    ...run, available: run.status === 'TERMINEE' ? await availableBackup(run) : null,
  })))
  let restore: RestoreCheck | null = null
  if (restoreEvent) {
    try { restore = JSON.parse(restoreEvent.message) as RestoreCheck } catch {}
  }
  const latestAutomatic = automaticEvent && fromBackupEvent(automaticEvent)
  return {
    sauvegardes,
    automatic: latestAutomatic && {
      ...latestAutomatic,
      available: latestAutomatic.status === 'TERMINEE' ? await availableBackup(latestAutomatic) : null,
    },
    restore,
    restoreConfigured: Boolean(process.env.BLACK_BARIL_RESTORE_DATABASE_URL),
  }
}

function postgresLock<T>(db: PrismaClient, key: number, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  return db.$transaction(async tx => {
    const [lock] = await tx.$queryRaw<{ held: boolean }[]>`SELECT pg_try_advisory_xact_lock(89233411, ${key}::integer) AS held`
    return lock?.held ? fn(tx) : null
  }, { maxWait: 5000, timeout: 750000 })
}

export function performPostgresBackup(db: PrismaClient, kind: PostgresBackup['kind'], actor = WORKER) {
  return postgresLock(db, 1, async tx => {
    const start = Date.now()
    let run: PostgresBackup | FailedBackup
    try {
      run = await createPostgresBackup(actor, undefined, kind)
    } catch {
      run = {
        id: randomUUID(), kind, label: kind === 'AUTOMATIQUE' ? 'Sauvegarde automatique' : 'Sauvegarde manuelle',
        scope: 'COMPLETE', status: 'ECHEC', by: actor, createdAt: new Date(start).toISOString(), durationMs: Date.now() - start,
      }
    }
    await tx.auditEvent.create({ data: {
      id: run.id, kind: run.status === 'ECHEC' ? 'DATABASE_BACKUP_FAILED' : 'DATABASE_BACKUP', actor, message: JSON.stringify(run),
    } })
    return run
  })
}

export function performRestoreCheck(db: PrismaClient) {
  return postgresLock(db, 2, async tx => {
    const id = randomUUID(), start = Date.now()
    let archive: string | null = null
    let status: RestoreCheck['status'] = 'ECHEC'
    let failure: string | undefined = 'Connexion à l’instance de recette'
    try {
      const admin = process.env.BLACK_BARIL_RESTORE_DATABASE_URL
      if (!admin) throw new Error('INSTANCE_DE_RECETTE_ABSENTE')
      const target = new URL(admin)
      const source = new URL(process.env.DATABASE_URL ?? '')
      if (target.hostname === source.hostname && (target.port || '5432') === (source.port || '5432')) {
        throw new Error('INSTANCE_DE_RECETTE_IDENTIQUE')
      }
      failure = 'Contrôle de l’archive et de son empreinte'
      const event = await tx.auditEvent.findFirst({ where: { kind: 'DATABASE_BACKUP' }, orderBy: { createdAt: 'desc' } })
      const run = event && fromBackupEvent(event)
      if (!run || run.status !== 'TERMINEE') throw new Error('ARCHIVE_ABSENTE')
      archive = run.label
      const file = path.join(/* turbopackIgnore: true */ folder(), archive)
      if (!await availableBackup(run) || await digest(file) !== run.sha256) throw new Error('EMPREINTE_INVALIDE')

      // Le nom provient exclusivement de ce processus. La suppression est limitée à la base qu'il vient de créer.
      const name = 'black_baril_restore_' + id.replaceAll('-', '')
      target.pathname = '/' + name
      const receipt = target.toString()
      const toolsConnection = postgresConnection(admin)
      const maintenance = ['-w', '-h', toolsConnection.args[2], '-p', toolsConnection.args[4], '-U', toolsConnection.args[6], '--maintenance-db', toolsConnection.args[8]]
      failure = 'Création de la base isolée'
      await runPostgresTool('createdb', [...maintenance, '--template=template0', name], admin, false)
      try {
        failure = 'Restauration du contenu PostgreSQL'
        await runPostgresTool('pg_restore', ['--no-owner', '--no-acl', '--exit-on-error', '--single-transaction', file], receipt)
        failure = 'Lecture des tables après restauration'
        await runPostgresTool('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-c',
          'SELECT count(*) FROM "Station"; SELECT count(*) FROM "Brand"; SELECT count(*) FROM "SaasInvoice"; SELECT count(*) FROM "TenantDataAudit";'], receipt)
        failure = undefined
      } finally {
        try {
          await runPostgresTool('dropdb', [...maintenance, name], admin, false)
        } catch (error) {
          failure = 'Nettoyage de la base isolée'
          throw error
        }
      }
      status = 'VERIFIEE'
    } catch {
      console.error('Essai de restauration PostgreSQL en échec.')
    }
    const result: RestoreCheck = { id, createdAt: new Date(start).toISOString(), status, archive, durationMs: Date.now() - start, failure }
    await tx.auditEvent.create({ data: { id, kind: RESTORE_EVENT, actor: WORKER, message: JSON.stringify(result) } })
    return result
  })
}
