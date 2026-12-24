import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { loadCompetitionReference } from '@/lib/tenant/competition-reference'
import { calculateLocalAccess } from '@/lib/local-routing'
import { competitionLocated } from '@/lib/competition'

export const dynamic = 'force-dynamic'
const paramsSchema = z.object({ source: z.string().min(1).max(150), targets: z.array(z.string().min(1).max(150)).min(1).max(6), version: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
export const GET = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const params = new URL(req.url).searchParams
  if ([...params.keys()].some(key => !['source', 'targets', 'version'].includes(key))) return NextResponse.json({ error: 'Paramètre routier inconnu.' }, { status: 400 })
  const parsed = paramsSchema.safeParse({ source: params.get('source'), targets: params.getAll('targets'), version: params.get('version') })
  if (!parsed.success || new Set(parsed.data.targets).size !== parsed.data.targets.length) return NextResponse.json({ error: 'Sélection routière invalide.' }, { status: 400 })
  const reference = await loadCompetitionReference(actor)
  if (reference.version !== parsed.data.version) return NextResponse.json({ error: 'Le référentiel a changé. Actualisez avant le calcul.' }, { status: 409 })
  const source = reference.stations.find(s => s.id === parsed.data.source)
  const targets = reference.stations.filter(s => parsed.data.targets.includes(s.id))
  if (!source || targets.length !== parsed.data.targets.length) return NextResponse.json({ error: 'Station introuvable dans votre périmètre.' }, { status: 404 })
  if (!competitionLocated(source) || targets.some(s => !competitionLocated(s) || s.id === source.id)) return NextResponse.json({ error: 'Les stations doivent avoir des positions exploitables distinctes.' }, { status: 400 })
  try {
    return NextResponse.json(await calculateLocalAccess(source, targets), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
  } catch {
    return NextResponse.json({ error: 'Le moteur routier local est indisponible ou non installé. Aucune donnée n’a été envoyée à un calculateur externe ; les distances directes restent disponibles.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
  }
}))
