import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { grilleSchema } from '@/lib/campagnes'
import { fixerPrix } from '@/lib/tenant/campagnes'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { corps, invalide, repondre } from '@/lib/tenant/reponses'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
/** Les prix que l'enseigne ou son agence saisit, par régie et par format. */
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = z.object({ version: z.number().int().min(0), data: grilleSchema }).strict().safeParse(await corps(request))
  return lu.success ? repondre(async () => fixerPrix(await getSessionUser(), lu.data.version, lu.data.data)) : invalide(lu.error)
}))
