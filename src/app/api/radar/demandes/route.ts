import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { dossierSchema, modificationSchema } from '@/lib/demandes-terrain'
import { CatalogConflictError } from '@/lib/tenant/catalog'
import { creerDemande, DemandeInputError, espaceDemandes, modifierDemande, supprimerDemande } from '@/lib/tenant/demandes-terrain'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceDemandes(await getSessionUser()), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })))

const invalide = (error: z.ZodError) => NextResponse.json({ error: error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
const repondre = async (action: () => Promise<string | void>, status = 200) => {
  try {
    const numero = await action()
    return NextResponse.json({ ok: true, ...(numero ? { numero } : {}) }, { status })
  } catch (error) {
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof DemandeInputError) return NextResponse.json({ error: error.message }, { status: 422 })
    throw error
  }
}
export const POST = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = dossierSchema.safeParse(await request.json().catch(() => null))
  return lu.success ? repondre(async () => creerDemande(await getSessionUser(), lu.data), 201) : invalide(lu.error)
}))
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = modificationSchema.safeParse(await request.json().catch(() => null))
  return lu.success ? repondre(async () => modifierDemande(await getSessionUser(), lu.data.numero, lu.data.version, lu.data.operation)) : invalide(lu.error)
}))
export const DELETE = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ numero: z.string().max(40), version: z.coerce.number().int().min(1) }).safeParse(Object.fromEntries(new URL(request.url).searchParams))
  return lu.success ? repondre(async () => supprimerDemande(await getSessionUser(), lu.data.numero, lu.data.version)) : invalide(lu.error)
}))
