import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { loadCompetitionReference } from '@/lib/tenant/competition-reference'
import { analyzeCompetition, comparisonBrand, competitionCsv, competitionFiltersSchema, selectCompetitionStations } from '@/lib/competition'

export const dynamic = 'force-dynamic'
const schema = z.object({ filters: competitionFiltersSchema, expectedVersion: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Les paramètres d’export sont invalides.' }, { status: 400 })
  const reference = await loadCompetitionReference(actor)
  if (reference.version !== parsed.data.expectedVersion) return NextResponse.json({ error: 'Le référentiel a changé. Actualisez l’analyse avant de l’exporter.' }, { status: 409 })
  const { filters } = parsed.data
  const stations = selectCompetitionStations(reference.stations, filters, reference.ownBrand, reference.districts)
  const comparison = comparisonBrand(filters, reference.ownBrand)
  const analysis = analyzeCompetition(stations, comparison, filters.radius)
  const jour = new Date().toISOString().slice(0, 10)
  return new NextResponse(competitionCsv(analysis, filters.radius), { headers: {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="black-baril-concurrence-${reference.ownBrand}-${jour}.csv"`,
    'Cache-Control': 'private, no-store', Vary: 'Cookie',
  } })
}))
