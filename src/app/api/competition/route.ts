import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { loadCompetitionReference } from '@/lib/tenant/competition-reference'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const params = new URL(req.url).searchParams
  if ([...params.keys()].some(key => !['brand', 'radius'].includes(key))) return NextResponse.json({ error: 'Paramètre de comparaison inconnu.' }, { status: 400 })
  if (params.has('brand') && params.get('brand') !== actor.brandSlug) return NextResponse.json({ error: 'La référence est votre enseigne connectée.' }, { status: 403 })
  if (params.has('radius') && (!Number.isFinite(Number(params.get('radius'))) || Number(params.get('radius')) < .5 || Number(params.get('radius')) > 50)) return NextResponse.json({ error: 'Rayon attendu entre 0,5 et 50 km.' }, { status: 400 })
  return NextResponse.json(await loadCompetitionReference(actor), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}))
