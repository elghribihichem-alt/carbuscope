import { NextResponse } from 'next/server'
import { platformDb } from '@/lib/db'
import { readPostgresOperations } from '@/lib/postgres-backup'
import { withPlatformSession } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export const GET = withPlatformSession(async () => {
  const { automatic, restore, restoreConfigured } = await readPostgresOperations(platformDb)
  const now = Date.now()
  const job = (id: string, label: string, periodHours: number, run: typeof automatic | typeof restore, available = true, detail?: string) => {
    const status = run?.status === 'ECHEC' ? 'ECHEC' : !available ? 'INDISPONIBLE' : !run ? 'NON_OBSERVEE'
      : now - Date.parse(run.createdAt) > periodHours * 3_600_000 ? 'EN_RETARD' : 'OK'
    return { id, label, periodHours, status, lastRun: run?.createdAt ?? null, durationMs: run?.durationMs ?? null, detail }
  }
  return NextResponse.json({ jobs: [
    job('backup', 'Sauvegarde automatique PostgreSQL', 30, automatic, automatic?.available !== false,
      automatic?.available === false ? 'Fichier absent ou taille différente du journal.' : undefined),
    job('restore', 'Essai de restauration isolé', 192, restore, restoreConfigured || Boolean(restore),
      restore?.failure ?? (!restoreConfigured && !restore ? 'Instance de recette ou tâche locale à configurer.' : undefined)),
  ] }, { headers: { 'Cache-Control': 'private, no-store' } })
})
