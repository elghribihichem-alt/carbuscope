/** POST { jeton } : la régie a ouvert son lien et demande un code. Il s'affiche chez l'enseigne, qui le dicte ; il n'est jamais renvoyé ici. */
import { platformDb } from '@/lib/db'
import { journalRegie, LIEN_PERIME } from '@/lib/regie/acces'
import { CODE_MINUTES, empreinte, jetonValide, preparerCode, tfail, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = (req: Request) => thandle(async () => {
  const { jeton } = await req.json().catch(() => null) as { jeton?: unknown } | null ?? {}
  if (!jetonValide(jeton)) return tfail(400, 'Lien invalide.')
  const a = await platformDb.regieAcces.findUnique({ where: { lienHash: empreinte(jeton) }, select: { id: true, tenantId: true, campagneId: true, regie: true, revoqueAt: true, codeDemandeAt: true, tenant: { select: { name: true } } } })
  if (!a || a.revoqueAt) return tfail(404, LIEN_PERIME)
  await preparerCode(platformDb.regieAcces, a)
  await journalRegie({ ...a, accesId: a.id }, 'REGIE_CODE')
  return tok({ enseigne: a.tenant.name, minutes: CODE_MINUTES })
})
