import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ajoutSchema, modificationSchema } from '@/lib/affichage'
import { getSessionUser } from '@/lib/auth'
import { ajouterPanneau, espaceAffichage, modifierPanneau, noterConstat, noterOrientation, retirerConstat, supprimerPanneau } from '@/lib/tenant/affichage'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceAffichage(await getSessionUser()), sansCache)))
export const POST = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = ajoutSchema.safeParse(await corps(request))
  return lu.success ? repondre(async () => ajouterPanneau(await getSessionUser(), lu.data.panneau, lu.data.constat), 201) : invalide(lu.error)
}))
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = modificationSchema.safeParse(await corps(request))
  if (!lu.success) return invalide(lu.error)
  const d = lu.data
  return repondre(async () => {
    const actor = await getSessionUser()
    return d.action === 'FICHE' ? modifierPanneau(actor, d.id, d.version, d.data) : d.action === 'CONSTAT' ? noterConstat(actor, d.id, d.version, d.data) : d.action === 'ORIENTATION' ? noterOrientation(actor, d.id, d.version, d.faceId, d.orientation) : retirerConstat(actor, d.id, d.version, d.constatId)
  })
}))
export const DELETE = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ id: z.string().min(1).max(80), version: z.coerce.number().int().min(1) }).safeParse(Object.fromEntries(new URL(request.url).searchParams))
  return lu.success ? repondre(async () => supprimerPanneau(await getSessionUser(), lu.data.id, lu.data.version)) : invalide(lu.error)
}))
