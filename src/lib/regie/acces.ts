/**
 * L'accès d'une régie (lot 16) : un lien personnel créé par l'enseigne, un code qu'elle dicte, puis une session limitée à UNE campagne.
 * Mêmes règles que l'accès terrain (src/lib/terrain/session.ts) : la régie n'a pas de compte et n'entre jamais dans l'espace de l'enseigne.
 */
import { cookies } from 'next/headers'
import { platformDb } from '@/lib/db'
import { empreinte, jetonValide, TerrainError } from '@/lib/terrain/session'

export const REGIE_COOKIE = 'bb-regie'
export type RegieCtx = { accesId: string; tenantId: string; campagneId: string; regie: string }
export const LIEN_PERIME = 'Ce lien n’est plus valable. Demandez-en un nouveau à l’enseigne.'

export async function regieCtx(): Promise<RegieCtx> {
  const raw = (await cookies()).get(REGIE_COOKIE)?.value, dire = 'Ouvrez le lien transmis par l’enseigne pour vous connecter.'
  if (!raw || !jetonValide(raw)) throw new TerrainError(401, dire, 'SESSION')
  const a = await platformDb.regieAcces.findUnique({ where: { sessionHash: empreinte(raw) }, select: { id: true, tenantId: true, campagneId: true, regie: true, revoqueAt: true, sessionExpireAt: true } })
  if (!a) throw new TerrainError(401, dire, 'SESSION')
  if (a.revoqueAt) throw new TerrainError(403, 'Votre accès a été fermé par l’enseigne.', 'REVOQUE')
  if (!a.sessionExpireAt || a.sessionExpireAt < new Date()) throw new TerrainError(401, 'Votre session a expiré : rouvrez le lien transmis par l’enseigne.', 'SESSION')
  return { accesId: a.id, tenantId: a.tenantId, campagneId: a.campagneId, regie: a.regie }
}
/** Trace dans l'historique de l'enseigne : qui et quand, jamais le contenu. */
export const journalRegie = (c: RegieCtx, action: string) => platformDb.tenantDataAudit.create({ data: { tenantId: c.tenantId, actorId: `regie:${c.accesId}`, actorName: c.regie, entityType: 'AD_CAMPAIGN', entityId: c.campagneId, action, before: {}, after: {} } })
