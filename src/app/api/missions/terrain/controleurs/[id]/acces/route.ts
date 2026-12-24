/**
 * POST : crée l'accès terrain d'un intervenant et renvoie son LIEN, montré une seule fois (seule l'empreinte est gardée).
 * Un nouveau lien révoque les précédents : l'ancien téléphone est déconnecté. DELETE : révoque tout accès.
 */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { empreinte, nouveauJeton } from '@/lib/terrain/session'
import { journal, ko, ok, pilote, urlBase } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'
// L'empreinte de session est gardée : revoqueAt suffit à bloquer, et le téléphone peut ainsi apprendre POURQUOI il est déconnecté.
const REVOCATION = () => ({ revoqueAt: new Date(), sessionExpireAt: null, codeHash: null, codeAffiche: null, codeExpireAt: null })

export const POST = withMatrix(withTenantErrors(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await pilote(), { id } = await ctx.params
  const c = await platformDb.terrainControleur.findFirst({ where: { tenantId: actor.tenantId, id }, select: { id: true, nom: true, statut: true } })
  if (!c) return ko(404, 'Intervenant introuvable.')
  if (c.statut === 'ECARTE') return ko(409, 'Intervenant écarté : rétablissez-le avant de lui créer un accès.')
  const jeton = nouveauJeton()
  await platformDb.$transaction([
    platformDb.terrainAcces.updateMany({ where: { tenantId: actor.tenantId, controleurId: id, revoqueAt: null }, data: REVOCATION() }),
    platformDb.terrainAcces.create({ data: { tenantId: actor.tenantId, controleurId: id, lienHash: empreinte(jeton), createdBy: actor.id } }),
  ])
  await journal(actor.tenantId, actor, 'TERRAIN_ACCES', id, 'LIEN_CREE', {}, { controleur: c.nom })
  return ok({ lien: `${urlBase(req)}/terrain/l/${jeton}`, controleur: c.nom }, 201)
}))

export const DELETE = withMatrix(withTenantErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await pilote(), { id } = await ctx.params
  const r = await platformDb.terrainAcces.updateMany({ where: { tenantId: actor.tenantId, controleurId: id, revoqueAt: null }, data: REVOCATION() })
  if (r.count) await journal(actor.tenantId, actor, 'TERRAIN_ACCES', id, 'ACCES_REVOQUE', {}, { liens: r.count })
  return ok({ revoques: r.count })
}))
