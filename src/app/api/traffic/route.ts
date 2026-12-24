import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { selectTraffic, trafficEntry, trafficFilters } from '@/lib/road-traffic'
import { roadTrafficPdf } from '@/lib/road-traffic-pdf'
import { roadTrafficWorkspace, saveTrafficEntry, TrafficInputError } from '@/lib/tenant/road-traffic'
import { CatalogConflictError } from '@/lib/tenant/catalog'
import { requireMatrix } from '@/lib/tenant/matrix'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { codeGouvernorat } from '@/lib/territoire/gouvernorats'
import { nomsEnseigne } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(async (request: Request) => {
  const actor = await getSessionUser()
  const params = new URL(request.url).searchParams
  if (!params.has('export')) return NextResponse.json(await roadTrafficWorkspace(actor))
  await requireMatrix(actor, 'traffic', 'export')
  const filters = trafficFilters.safeParse(Object.fromEntries(params))
  if (!filters.success) return NextResponse.json({ error: 'Périmètre d’export invalide.' }, { status: 400 })
  const workspace = await roadTrafficWorkspace(actor)
  const { noms } = await nomsEnseigne(actor!.tenantId!)
  const bytes = roadTrafficPdf(workspace, selectTraffic(workspace, filters.data), filters.data, nom => noms.get(codeGouvernorat(nom) ?? '') ?? nom)
  return new Response(new Uint8Array(bytes), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="black-baril-trafic-routier.pdf"',
    'Cache-Control': 'private, no-store',
  } })
})

const save = withMatrix(async (request: Request) => {
  const parsed = trafficEntry.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
  if (Boolean(parsed.data.entry) !== (request.method === 'PATCH')) {
    return NextResponse.json({ error: 'Version de fiche incompatible avec cette opération.' }, { status: 400 })
  }
  try {
    await saveTrafficEntry(await getSessionUser(), parsed.data)
    return NextResponse.json({ ok: true }, { status: request.method === 'POST' ? 201 : 200 })
  } catch (error) {
    if (error instanceof CatalogConflictError || error instanceof TrafficInputError) {
      return NextResponse.json({ error: error.message }, { status: error instanceof CatalogConflictError ? 409 : 422 })
    }
    throw error
  }
})

export const POST = save
export const PATCH = save
