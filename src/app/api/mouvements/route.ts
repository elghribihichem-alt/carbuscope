import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { modificationSchema, nouveauSchema } from '@/lib/mouvements'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { annulerMouvement, espaceMouvements, modifierNouvelle, noterNouvelle, proposerMouvement, supprimerNouvelle } from '@/lib/tenant/mouvements'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withTenantErrors } from '@/lib/tenant/route-errors'

/** Mouvements du marché. Une fermeture, des travaux ou une reprise se notent dans le journal de la station : `/api/stations/[id]/evenements`. */
export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceMouvements(await getSessionUser()), sansCache)))
export const POST = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = nouveauSchema.safeParse(await corps(request))
  return lu.success ? repondre(async () => noterNouvelle(await getSessionUser(), lu.data), 201) : invalide(lu.error)
}))
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = modificationSchema.safeParse(await corps(request))
  if (!lu.success) return invalide(lu.error)
  const d = lu.data
  return repondre(async () => {
    const actor = await getSessionUser()
    return d.action === 'FICHE' ? modifierNouvelle(actor, d.id, d.version, d.data) : d.action === 'ANNULER' ? annulerMouvement(actor, d.id, d.version) : proposerMouvement(actor, d.id, d.version)
  })
}))
export const DELETE = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ id: z.string().min(1).max(80), version: z.coerce.number().int().min(1) }).safeParse(Object.fromEntries(new URL(request.url).searchParams))
  return lu.success ? repondre(async () => supprimerNouvelle(await getSessionUser(), lu.data.id, lu.data.version)) : invalide(lu.error)
}))
