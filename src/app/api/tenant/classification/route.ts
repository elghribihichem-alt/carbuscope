import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { GRILLE_DEPART, grilleSchema } from '@/lib/station-classification'
import { lireGrille } from '@/lib/tenant/classification'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { loadTenantStations } from '@/lib/tenant/stations'

export const dynamic = 'force-dynamic'
const entree = z.object({ grille: grilleSchema, version: z.number().int().min(0) }).strict()

/** La grille, et les mesures des stations visibles : l'écran montre l'effet d'un réglage avant de l'enregistrer. */
export const GET = withMatrix(async () => {
  const actor = await getSessionUser()
  if (!actor?.tenantId) return NextResponse.json({ error: 'Session enseigne requise.' }, { status: 403 })
  const [lue, stations] = await Promise.all([lireGrille(actor), loadTenantStations(actor)])
  return NextResponse.json({ ...lue, stations: stations.flatMap(s => s.mesuresClasse ? [{ propre: s.brandId === actor.tenantId, imposee: s.classification?.imposee ? s.classification.category : null, mesures: s.mesuresClasse }] : []) }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
})

export const PATCH = withMatrix(async (req: Request) => {
  const actor = await getSessionUser()
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') return NextResponse.json({ error: 'Session enseigne requise.' }, { status: 403 })
  const lue = entree.safeParse(await req.json().catch(() => null)), tenantId = actor.tenantId
  if (!lue.success) return NextResponse.json({ error: lue.error.issues.find(i => i.code === 'custom')?.message ?? 'Valeur hors limites : poids et points de 0 à 100, seuils de 1 à 100, noms de 20 caractères au plus.' }, { status: 400 })
  const { grille, version } = lue.data
  const fait = await platformDb.$transaction(async tx => {
    const cle = { tenantId, entityType: 'CLASSIFICATION_CONFIG', entityId: 'default' }, avant = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: cle } })
    if ((avant?.version ?? 0) !== version) return false
    await tx.tenantCatalogValue.upsert({ where: { tenantId_entityType_entityId: cle }, create: { ...cle, values: grille }, update: { values: grille, version: { increment: 1 } } })
    await tx.tenantDataAudit.create({ data: { tenantId, actorId: actor.id, actorName: actor.name, entityType: cle.entityType, entityId: 'default', action: 'UPDATE', before: avant?.values ?? GRILLE_DEPART, after: grille } })
    return true
  })
  return fait ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'La grille a changé entre-temps. Rechargez-la.' }, { status: 409 })
})
