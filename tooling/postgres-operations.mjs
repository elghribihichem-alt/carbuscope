import { PrismaClient } from '@prisma/client'
import { performPostgresBackup, performRestoreCheck } from '../src/lib/postgres-backup.ts'

const [operation] = process.argv.slice(2)
if (!['backup', 'restore-check'].includes(operation) || process.argv.length !== 3) {
  throw new Error('Commande attendue : backup ou restore-check.')
}

const db = new PrismaClient()
try {
  const run = operation === 'backup' ? await performPostgresBackup(db, 'AUTOMATIQUE') : await performRestoreCheck(db)
  console.log(JSON.stringify(run ? { status: run.status, id: run.id, durationMs: run.durationMs } : { status: 'DEJA_EN_COURS' }))
  if (run?.status === 'ECHEC') process.exitCode = 1
} catch {
  console.error('Exécution PostgreSQL indisponible. Vérifiez la connexion et les journaux de l’ordonnanceur.')
  process.exitCode = 1
} finally {
  await db.$disconnect()
}
