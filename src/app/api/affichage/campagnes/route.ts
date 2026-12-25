import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { campagneSchema } from '@/lib/campagnes'
import { creerCampagne, espaceCampagnes, modifierCampagne, supprimerCampagne } from '@/lib/tenant/campagnes'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
const id = z.string().min(1).max(80)
export const GET = withMatrix(withTenantErrors(async () => NextResponse.json(await espaceCampagnes(await getSessionUser()), sansCache)))
export const POST = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = campagneSchema.safeParse(await corps(request))
  return lu.success ? repondre(async () => creerCampagne(await getSessionUser(), lu.data), 201) : invalide(lu.error)
}))
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ id, version: z.number().int().min(1), data: campagneSchema }).strict().safeParse(await corps(request))
  return lu.success ? repondre(async () => modifierCampagne(await getSessionUser(), lu.data.id, lu.data.version, lu.data.data)) : invalide(lu.error)
}))
export const DELETE = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ id, version: z.coerce.number().int().min(1) }).safeParse(Object.fromEntries(new URL(request.url).searchParams))
  return lu.success ? repondre(async () => supprimerCampagne(await getSessionUser(), lu.data.id, lu.data.version)) : invalide(lu.error)
}))
