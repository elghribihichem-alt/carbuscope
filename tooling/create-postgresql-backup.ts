import fs from 'node:fs'
import { PrismaClient } from '@prisma/client'
import { createPostgresBackup } from '../src/lib/postgres-backup'

const db = new PrismaClient()
try {
  const backup = await createPostgresBackup('black-baril-migration')
  await db.auditEvent.create({ data: { id: backup.id, kind: 'DATABASE_BACKUP', actor: 'black-baril-migration', message: JSON.stringify(backup) } })
  fs.writeFileSync('local-recovery/postgresql-first-backup.json', JSON.stringify(backup, null, 2))
  console.log(JSON.stringify({ ok: true, file: backup.label, sizeMb: backup.sizeMb, sha256: backup.sha256 }))
} finally { await db.$disconnect() }
