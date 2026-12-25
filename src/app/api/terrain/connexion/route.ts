/** POST /api/terrain/connexion — { jeton, code } : vérifie le code et ouvre la session (cookie httpOnly, 14 jours). */
import { platformDb } from '@/lib/db'
import { TERRAIN_COOKIE, empreinte, jetonValide, journalTerrain, ouvrirSession, tfail, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  return thandle(async () => {
    const body = await req.json().catch(() => null) as { jeton?: unknown; code?: unknown } | null
    if (!jetonValide(body?.jeton)) return tfail(400, 'Lien invalide.')
    const acces = await platformDb.terrainAcces.findUnique({ where: { lienHash: empreinte(body!.jeton as string) }, select: { id: true, revoqueAt: true, codeHash: true, codeExpireAt: true, tentatives: true, controleur: { select: { id: true, tenantId: true, nom: true, statut: true } } } })
    if (!acces || acces.revoqueAt || acces.controleur.statut === 'ECARTE') return tfail(404, 'Ce lien n’est plus valable. Demandez un nouveau lien à votre responsable.')
    await ouvrirSession(platformDb.terrainAcces, acces, body?.code, TERRAIN_COOKIE)
    await journalTerrain(acces.controleur.tenantId, acces.controleur.id, acces.controleur.nom, 'TERRAIN_CONNEXION')
    return tok()
  })
}
