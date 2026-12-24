import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { loadCompetitionReference } from '@/lib/tenant/competition-reference'
import { analyzeCompetition, comparisonBrand, competitionCsv, competitionFiltersSchema, selectCompetitionStations } from '@/lib/competition'

export const dynamic = 'force-dynamic'
const schema = z.object({ filters: competitionFiltersSchema, format: z.enum(['json', 'csv']), expectedVersion: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Les paramètres d’export sont invalides.' }, { status: 400 })
  const reference = await loadCompetitionReference(actor)
  if (reference.version !== parsed.data.expectedVersion) return NextResponse.json({ error: 'Le référentiel a changé. Actualisez l’analyse avant de l’exporter.' }, { status: 409 })
  const { filters, format } = parsed.data
  const stations = selectCompetitionStations(reference.stations, filters, reference.ownBrand, reference.districts)
  const comparison = comparisonBrand(filters, reference.ownBrand)
  const analysis = analyzeCompetition(stations, comparison, filters.radius)
  const generatedAt = new Date().toISOString()
  const report = { title: 'BLACK BARIL · Concurrence', generatedAt, reference: { ...reference, stations: undefined }, comparisonBrand: comparison, filters, analysis,
    method: 'Effectifs du référentiel filtré, pas de parts de ventes. Distances à vol d’oiseau entre positions exploitables, pas d’itinéraires ni de pertes déduites. Services : taux sur réponses documentées, effectifs connus indiqués. Référentiel potentiellement incomplet ; positions non vérifiées sur le terrain.' }
  return new NextResponse(format === 'json' ? JSON.stringify(report, null, 2) : competitionCsv(analysis, filters.radius), { headers: {
    'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="black-baril-concurrence-${reference.ownBrand}-${generatedAt.slice(0, 10)}.${format}"`,
    'Cache-Control': 'private, no-store', Vary: 'Cookie',
  } })
}))
