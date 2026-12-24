import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { canManageStation } from '@/lib/station-permissions'
import { canWritePlatform } from '@/lib/tenant/platform-write-policy'
import { CatalogConflictError } from '@/lib/tenant/catalog'
import { SharedStationError } from '@/lib/shared-station-edit'
import { enregistrerEvenement, lireJournal, EvenementError } from '@/lib/tenant/station-events'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

/** Journal d'état d'une station : socle + espace de l'utilisateur. */
export const GET = withMatrix(withTenantErrors(async (_req: NextRequest, { params }: Ctx) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const { id } = await params
  try {
    return NextResponse.json({ evenements: await lireJournal(actor, id) }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    // Erreur de base (table absente, client non régénéré…) : message lisible et code Prisma, jamais de détail SQL.
    const code = (error as { code?: string })?.code
    if (code) { console.error('[journal-stations] lecture', code, (error as Error).message); return NextResponse.json({ error: 'Journal indisponible.', code }, { status: 500 }) }
    throw error
  }
}))

/** Établit l'état : socle pour le super-administrateur, personnalisation privée pour un tenant. */
export const POST = withMatrix(withTenantErrors(async (req: NextRequest, { params }: Ctx) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  if (!canManageStation(actor, null)) return NextResponse.json({ error: 'Votre profil ne permet pas de modifier l’état des stations.' }, { status: 403 })
  if (actor.role === 'SUPER_ADMIN' && !canWritePlatform(actor.platformMfa, req.url)) return NextResponse.json({ error: 'Activez la 2FA puis reconnectez-vous pour modifier le référentiel commun.' }, { status: 403 })
  const { id } = await params
  const body = await req.json().catch(() => null)
  try {
    const station = await enregistrerEvenement(actor, id, body)
    return NextResponse.json({ station }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof ZodError) return NextResponse.json({ error: 'Événement invalide.' }, { status: 400 })
    if (error instanceof EvenementError || error instanceof SharedStationError) return NextResponse.json({ error: error.message }, { status: error.status })
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    const code = (error as { code?: string })?.code
    if (code) { console.error('[journal-stations] écriture', code, (error as Error).message); return NextResponse.json({ error: 'Enregistrement impossible.', code }, { status: 500 }) }
    throw error
  }
}))
