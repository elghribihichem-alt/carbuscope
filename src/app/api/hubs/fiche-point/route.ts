import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { contexteFiche, fichePoint } from '@/lib/tenant/fiche-point'

export const dynamic = 'force-dynamic'
const MAX_LOT = 100
const entree = z.object({ lat: z.coerce.number().min(30).max(38), lng: z.coerce.number().min(7).max(12), objectif: z.enum(['hub', 'station']).default('hub') })

/** Fiche d'un point (hub de services ou nouvelle station) : mesures depuis le point, score sur données réelles. */
export const GET = withMatrix(withTenantErrors(async (request: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const q = new URL(request.url).searchParams
  const parsed = entree.safeParse({ lat: q.get('lat'), lng: q.get('lng'), objectif: q.get('objectif') ?? undefined })
  if (!parsed.success) return NextResponse.json({ error: 'Point hors de la Tunisie ou coordonnées invalides.' }, { status: 400 })
  return NextResponse.json(await fichePoint(actor, parsed.data.lat, parsed.data.lng, parsed.data.objectif), { headers: { 'Cache-Control': 'private, no-store' } })
}))

const lot = z.object({ objectifs: z.array(z.enum(['hub', 'station'])).min(1).max(2).default(['hub']), points: z.array(z.object({ lat: z.number().min(30).max(38), lng: z.number().min(7).max(12) })).min(1).max(MAX_LOT) })

/** Lot de points (veille terrain importée) : la ou les lectures demandées pour chaque point. Lecture seule. */
export const POST = withMatrix(withTenantErrors(async (request: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const parsed = lot.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: `Lot invalide : 1 à ${MAX_LOT} points situés en Tunisie.` }, { status: 400 })
  const ctx = await contexteFiche(actor)
  const resultats = new Array(parsed.data.points.length)
  let i = 0
  async function travailleur() {
    while (i < parsed.data!.points.length) {
      const k = i++, { lat, lng } = parsed.data!.points[k]
      const r: Record<string, unknown> = {}
      for (const o of parsed.data!.objectifs) r[o] = await fichePoint(actor!, lat, lng, o, ctx)
      resultats[k] = r
    }
  }
  await Promise.all([travailleur(), travailleur(), travailleur(), travailleur()])
  return NextResponse.json({ resultats }, { headers: { 'Cache-Control': 'private, no-store' } })
}))
