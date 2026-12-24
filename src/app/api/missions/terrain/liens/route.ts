/** GET : liens d'inscription au vivier · POST : nouveau lien (renvoyé une seule fois ; seule son empreinte est gardée). */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { LIENS_ACTIFS_MAX, empreinteJeton, lienCreateSchema, lienUtilisable } from '@/lib/terrain/inscription'
import { nouveauJeton } from '@/lib/terrain/session'
import { journal, ko, ok, pilote, urlBase } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await pilote()
  const liens = await platformDb.terrainLienInscription.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, libelle: true, canal: true, actif: true, expireAt: true, createdAt: true, _count: { select: { inscrits: true } } } })
  return ok({ liens: liens.map(l => ({ id: l.id, libelle: l.libelle, canal: l.canal, utilisable: lienUtilisable(l), actif: l.actif, expireLe: l.expireAt?.toISOString() ?? null, creeLe: l.createdAt.toISOString(), inscrits: l._count.inscrits })) })
}))

export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await pilote()
  const p = lienCreateSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return ko(400, p.error.issues.map(i => i.message).join(' · '))
  const actifs = await platformDb.terrainLienInscription.count({ where: { tenantId: actor.tenantId, actif: true } })
  if (actifs >= LIENS_ACTIFS_MAX) return ko(409, `${LIENS_ACTIFS_MAX} liens actifs au plus : désactivez-en un.`)
  const jeton = nouveauJeton()
  const l = await platformDb.terrainLienInscription.create({ data: { tenantId: actor.tenantId, libelle: p.data.libelle, canal: p.data.canal, jetonHash: empreinteJeton(jeton), expireAt: p.data.dureeJours ? new Date(Date.now() + p.data.dureeJours * 86_400_000) : null, createdBy: actor.id } })
  await journal(actor.tenantId, actor, 'TERRAIN_LIEN', l.id, 'CREATION', {}, { libelle: l.libelle, canal: l.canal })
  return ok({ id: l.id, lien: `${urlBase(req)}/inscription/${jeton}` }, 201)
}))
