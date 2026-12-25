/** Suivre une campagne avec ses régies : lire, inviter ou fermer un accès, accepter ou refuser un envoi. */
import { z } from 'zod'
import { texte } from '@/lib/affichage'
import { getSessionUser } from '@/lib/auth'
import { accepterDepot, espaceSuivi, fermerAcces, inviterRegie, refuserDepot } from '@/lib/tenant/depots-regie'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { urlBase } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'
const id = z.string().min(1).max(80), campagne = id
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('INVITER'), campagne, regie: z.string().min(1).max(80) }).strict(),
  z.object({ action: z.literal('FERMER'), campagne, id }).strict(),
  z.object({ action: z.literal('ACCEPTER'), campagne, id, reprendre: z.boolean().default(false) }).strict(),
  z.object({ action: z.literal('REFUSER'), campagne, id, motif: texte(160, 3, 'Dites pourquoi en quelques mots : la régie le lira.') }).strict(),
])
export const GET = withMatrix(withTenantErrors(async (request: Request) => {
  const r = await repondre(async () => espaceSuivi(await getSessionUser(), new URL(request.url).searchParams.get('campagne') ?? ''))
  for (const [k, v] of Object.entries(sansCache.headers)) r.headers.set(k, v)
  return r
}))
export const PATCH = withMatrix(withTenantErrors(async (request: Request) => {
  const lu = action.safeParse(await corps(request))
  if (!lu.success) return invalide(lu.error)
  const d = lu.data, acteur = await getSessionUser()
  return repondre(async (): Promise<unknown> => d.action === 'INVITER' ? `${urlBase(request)}/regie/l/${await inviterRegie(acteur, d.campagne, d.regie)}` : d.action === 'FERMER' ? fermerAcces(acteur, d.campagne, d.id) : d.action === 'ACCEPTER' ? accepterDepot(acteur, d.campagne, d.id, d.reprendre) : refuserDepot(acteur, d.campagne, d.id, d.motif))
}))
