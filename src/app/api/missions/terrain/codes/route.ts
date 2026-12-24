/**
 * GET : codes de connexion EN ATTENTE. Sans fournisseur SMS, le responsable voit le code demandé par l'intervenant
 * (10 minutes) et le lui dicte au téléphone : il vérifie ainsi de vive voix qu'il parle à la bonne personne.
 */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await pilote(), now = new Date()
  const rows = await platformDb.terrainAcces.findMany({
    where: { tenantId: actor.tenantId, revoqueAt: null, codeAffiche: { not: null }, codeExpireAt: { gt: now } },
    orderBy: { codeDemandeAt: 'desc' }, take: 50,
    select: { codeAffiche: true, codeExpireAt: true, codeDemandeAt: true, controleur: { select: { id: true, nom: true, telephone: true } } },
  })
  return ok({ codes: rows.map(r => ({ controleurId: r.controleur.id, nom: r.controleur.nom, telephone: r.controleur.telephone, code: r.codeAffiche, demandeLe: r.codeDemandeAt?.toISOString() ?? null, expireLe: r.codeExpireAt!.toISOString() })) })
}))
