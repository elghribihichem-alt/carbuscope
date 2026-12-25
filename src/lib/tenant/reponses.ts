import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { AffichageError } from './affichage'
import { CatalogConflictError } from './catalog'
import { MouvementError } from './mouvements'
import { PointInputError } from './registre-terrain'

/** Réponses communes des registres (points, garages, mouvements), espace enseigne et console. */
export const sansCache = { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } }
export const corps = (request: Request) => request.json().catch(() => null)
export const invalide = (error: z.ZodError) => NextResponse.json({ error: error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
export async function repondre(action: () => Promise<unknown>, status = 200) {
  try { return NextResponse.json({ ok: true, resultat: await action() ?? null }, { status }) }
  catch (error) {
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof PointInputError || error instanceof MouvementError || error instanceof AffichageError) return NextResponse.json({ error: error.message }, { status: 422 })
    throw error
  }
}
