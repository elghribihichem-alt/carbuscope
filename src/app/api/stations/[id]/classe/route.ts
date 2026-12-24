import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { calculer, impositionSchema } from '@/lib/station-classification'
import { CLASSE_IMPOSEE, lireGrille, lireImposition } from '@/lib/tenant/classification'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { loadTenantStations } from '@/lib/tenant/stations'

export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ id: string }> }
const entree = z.object({ imposition: impositionSchema.nullable(), version: z.number().int().min(0) }).strict()

async function station(ctx: Context) {
  const actor = await getSessionUser(), { id } = await ctx.params
  if (!actor?.tenantId) return { refus: NextResponse.json({ error: 'Session enseigne requise.' }, { status: 403 }) } as const
  const row = (await loadTenantStations(actor)).find(s => s.id === id)
  if (!row) return { refus: NextResponse.json({ error: 'Station introuvable.' }, { status: 404 }) } as const
  return { actor, tenantId: actor.tenantId, id, row } as const
}

/** Le détail du calcul et, s'il y en a une, la classe imposée. */
export const GET = withMatrix(async (_req: Request, ctx: Context) => {
  const s = await station(ctx)
  if (s.refus) return s.refus
  const [ligne, { grille }] = await Promise.all([
    platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: s.tenantId, entityType: CLASSE_IMPOSEE, entityId: s.id } } }), lireGrille(s.actor),
  ])
  return NextResponse.json({ grille, mesures: s.row.mesuresClasse, calcul: s.row.mesuresClasse && calculer(s.row.mesuresClasse, grille), imposition: lireImposition(ligne?.values), version: ligne?.version ?? 0 }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
})

/** Impose une classe avec un motif, ou revient au calcul (imposition: null). Tout passage est gardé dans l'historique de l'enseigne. */
export const PATCH = withMatrix(async (req: Request, ctx: Context) => {
  const s = await station(ctx)
  if (s.refus) return s.refus
  const { actor, tenantId, id } = s
  if (actor.role === 'SUPER_ADMIN') return NextResponse.json({ error: 'Session enseigne requise.' }, { status: 403 })
  const lue = entree.safeParse(await req.json().catch(() => null))
  if (!lue.success) return NextResponse.json({ error: 'Choisissez une classe et donnez un motif de 5 à 300 caractères.' }, { status: 400 })
  const { imposition, version } = lue.data
  const fait = await platformDb.$transaction(async tx => {
    const cle = { tenantId, entityType: CLASSE_IMPOSEE, entityId: id }, avant = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: cle } })
    if ((avant?.version ?? 0) !== version) return false
    const values = imposition ? { ...imposition, par: actor.name, parId: actor.id, le: new Date().toISOString() } : { classe: null, par: actor.name, parId: actor.id, le: new Date().toISOString() }
    await tx.tenantCatalogValue.upsert({ where: { tenantId_entityType_entityId: cle }, create: { ...cle, values }, update: { values, version: { increment: 1 } } })
    await tx.tenantDataAudit.create({ data: { tenantId, actorId: actor.id, actorName: actor.name, entityType: CLASSE_IMPOSEE, entityId: id, action: imposition ? 'IMPOSE' : 'CALCUL', before: avant?.values ?? {}, after: values } })
    return true
  })
  return fait ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'La classe a changé entre-temps. Fermez puis rouvrez la fenêtre.' }, { status: 409 })
})
