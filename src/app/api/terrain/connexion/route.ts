/** POST /api/terrain/connexion — { jeton, code } : vérifie le code et ouvre la session (cookie httpOnly, 14 jours). */
import { cookies } from 'next/headers'
import { platformDb } from '@/lib/db'
import { CODE_ESSAIS, SESSION_JOURS, TERRAIN_COOKIE, empreinte, jetonValide, journalTerrain, memeEmpreinte, nouveauJeton, tfail, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  return thandle(async () => {
    const body = await req.json().catch(() => null) as { jeton?: unknown; code?: unknown } | null
    if (!jetonValide(body?.jeton)) return tfail(400, 'Lien invalide.')
    const code = typeof body?.code === 'string' ? body.code.replace(/\s/g, '') : ''
    if (!/^\d{6}$/.test(code)) return tfail(400, 'Le code a 6 chiffres.')
    const acces = await platformDb.terrainAcces.findUnique({ where: { lienHash: empreinte(body!.jeton as string) }, select: { id: true, revoqueAt: true, codeHash: true, codeExpireAt: true, tentatives: true, controleur: { select: { id: true, tenantId: true, nom: true, statut: true } } } })
    if (!acces || acces.revoqueAt || acces.controleur.statut === 'ECARTE') return tfail(404, 'Ce lien n’est plus valable. Demandez un nouveau lien à votre responsable.')
    if (!acces.codeHash || !acces.codeExpireAt || acces.codeExpireAt < new Date()) return tfail(410, 'Code expiré : demandez-en un nouveau.')
    if (acces.tentatives >= CODE_ESSAIS) return tfail(429, 'Trop d’essais : demandez un nouveau code.')
    if (!memeEmpreinte(acces.codeHash, empreinte(code))) {
      await platformDb.terrainAcces.update({ where: { id: acces.id }, data: { tentatives: { increment: 1 } } })
      const reste = CODE_ESSAIS - acces.tentatives - 1
      return tfail(401, reste > 0 ? `Code incorrect. Encore ${reste} essai${reste > 1 ? 's' : ''}.` : 'Code incorrect. Demandez un nouveau code.')
    }
    const session = nouveauJeton(), expire = new Date(Date.now() + SESSION_JOURS * 86_400_000)
    await platformDb.terrainAcces.update({ where: { id: acces.id }, data: { codeHash: null, codeAffiche: null, codeExpireAt: null, tentatives: 0, sessionHash: empreinte(session), sessionExpireAt: expire } })
    ;(await cookies()).set(TERRAIN_COOKIE, session, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && process.env.TERRAIN_COOKIE_INSECURE !== '1', path: '/', expires: expire })
    await journalTerrain(acces.controleur.tenantId, acces.controleur.id, acces.controleur.nom, 'TERRAIN_CONNEXION')
    return tok()
  })
}
