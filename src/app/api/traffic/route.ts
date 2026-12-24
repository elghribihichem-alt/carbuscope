import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { analyserTrafic, comptageEntree, filtresSchema } from '@/lib/comptages-routiers'
import { comptagesPdf } from '@/lib/comptages-routiers-pdf'
import { enregistrerComptage, espaceTrafic, supprimerComptage, TrafficInputError } from '@/lib/tenant/comptages-routiers'
import { CatalogConflictError } from '@/lib/tenant/catalog'
import { requireMatrix } from '@/lib/tenant/matrix'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { nomsEnseigne } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'
const prive = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export const GET = withMatrix(withTenantErrors(async (request: Request) => {
  const actor = await getSessionUser(), params = new URL(request.url).searchParams
  if (!params.has('export')) return NextResponse.json(await espaceTrafic(actor), { headers: prive })
  await requireMatrix(actor, 'traffic', 'export')
  const filtres = filtresSchema.safeParse(Object.fromEntries(params))
  if (!filtres.success) return NextResponse.json({ error: 'Périmètre d’export invalide.' }, { status: 400 })
  const espace = await espaceTrafic(actor), { noms } = await nomsEnseigne(actor!.tenantId!)
  const octets = comptagesPdf(espace, analyserTrafic(espace, filtres.data), filtres.data, code => noms.get(code) ?? code)
  return new Response(new Uint8Array(octets), { headers: { ...prive, 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="black-baril-trafic-routier.pdf"' } })
}))

const erreurs = async (action: () => Promise<void>, status = 200) => {
  try {
    await action()
    return NextResponse.json({ ok: true }, { status })
  } catch (error) {
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof TrafficInputError) return NextResponse.json({ error: error.message }, { status: 422 })
    throw error
  }
}
const enregistrer = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = comptageEntree.safeParse(await request.json().catch(() => null))
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
  if (Boolean(lu.data.fiche) !== (request.method === 'PATCH')) return NextResponse.json({ error: 'Version de fiche incompatible avec cette opération.' }, { status: 400 })
  return erreurs(async () => enregistrerComptage(await getSessionUser(), lu.data), request.method === 'POST' ? 201 : 200)
}))
export const POST = enregistrer
export const PATCH = enregistrer

export const DELETE = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ id: z.string().min(1).max(80), version: z.coerce.number().int().min(1) }).safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!lu.success) return NextResponse.json({ error: 'Fiche invalide.' }, { status: 400 })
  return erreurs(async () => supprimerComptage(await getSessionUser(), lu.data.id, lu.data.version))
}))
