/** POST { jeton, code } : ouvre la session de la régie (cookie httpOnly, 14 jours), limitée à une campagne. */
import { platformDb } from '@/lib/db'
import { journalRegie, LIEN_PERIME, REGIE_COOKIE } from '@/lib/regie/acces'
import { empreinte, jetonValide, ouvrirSession, tfail, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = (req: Request) => thandle(async () => {
  const { jeton, code } = await req.json().catch(() => null) as { jeton?: unknown; code?: unknown } | null ?? {}
  if (!jetonValide(jeton)) return tfail(400, 'Lien invalide.')
  const a = await platformDb.regieAcces.findUnique({ where: { lienHash: empreinte(jeton) }, select: { id: true, tenantId: true, campagneId: true, regie: true, revoqueAt: true, codeHash: true, codeExpireAt: true, tentatives: true } })
  if (!a || a.revoqueAt) return tfail(404, LIEN_PERIME)
  await ouvrirSession(platformDb.regieAcces, a, code, REGIE_COOKIE)
  await journalRegie({ ...a, accesId: a.id }, 'REGIE_CONNEXION')
  return tok()
})
