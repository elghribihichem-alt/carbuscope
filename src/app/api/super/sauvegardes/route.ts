import { NextResponse } from 'next/server'
import { platformDb } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { withPlatformSession } from '@/lib/tenant/route-errors'
import { performPostgresBackup, readPostgresOperations } from '@/lib/postgres-backup'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export const GET = withPlatformSession(async () => {
  const data = await readPostgresOperations(platformDb)
  return NextResponse.json({
    ...data,
    stats: {
      total: data.sauvegardes.length,
      tailleTotaleMb: data.sauvegardes.reduce((sum, backup) => sum + (backup.status === 'TERMINEE' && backup.available ? backup.sizeMb : 0), 0),
      dernierStatut: data.sauvegardes[0]?.status ?? '—',
    },
  }, { headers: { 'Cache-Control': 'private, no-store' } })
})

export const POST = withPlatformSession(async (_request: Request) => {
  const actor = (await getSessionUser())!
  const sauvegarde = await performPostgresBackup(platformDb, 'MANUELLE', actor.email)
  if (!sauvegarde) return NextResponse.json({ error: 'Une sauvegarde PostgreSQL est déjà en cours.' }, { status: 409 })
  if (sauvegarde.status === 'ECHEC') {
    return NextResponse.json({ error: 'Échec de la sauvegarde PostgreSQL. Consultez les journaux serveur.' }, { status: 500 })
  }
  return NextResponse.json({ sauvegarde }, { status: 201 })
})

export const PATCH = withPlatformSession(async (_request: Request) => NextResponse.json({
  error: 'La restauration s’effectue dans une instance isolée avec vérification avant bascule.',
}, { status: 409 }))
