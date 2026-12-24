/**
 * POST /api/terrain/code — { jeton } : l'intervenant a ouvert son lien et demande un code à 6 chiffres (10 min, 5 essais,
 * un nouveau code par minute au plus). Sans fournisseur SMS, le code n'est JAMAIS renvoyé au téléphone : il s'affiche
 * chez le responsable (« Codes en attente »), qui le dicte à l'intervenant.
 */
import { platformDb } from '@/lib/db'
import { CODE_INTERVALLE_S, CODE_MINUTES, empreinte, jetonValide, journalTerrain, nouveauCode, tfail, thandle, tok } from '@/lib/terrain/session'
import { masquer } from '@/lib/terrain/vivier'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  return thandle(async () => {
    const body = await req.json().catch(() => null) as { jeton?: unknown } | null
    if (!jetonValide(body?.jeton)) return tfail(400, 'Lien invalide.')
    const acces = await platformDb.terrainAcces.findUnique({ where: { lienHash: empreinte(body!.jeton as string) }, select: { id: true, revoqueAt: true, codeDemandeAt: true, controleur: { select: { id: true, tenantId: true, nom: true, telephone: true, statut: true } } } })
    if (!acces || acces.revoqueAt || acces.controleur.statut === 'ECARTE') return tfail(404, 'Ce lien n’est plus valable. Demandez un nouveau lien à votre responsable.')
    const now = Date.now()
    if (acces.codeDemandeAt && now - acces.codeDemandeAt.getTime() < CODE_INTERVALLE_S * 1000) return tfail(429, 'Un code vient d’être demandé : patientez une minute avant d’en demander un autre.')
    const code = nouveauCode()
    await platformDb.terrainAcces.update({ where: { id: acces.id }, data: { codeHash: empreinte(code), codeAffiche: code, codeExpireAt: new Date(now + CODE_MINUTES * 60_000), codeDemandeAt: new Date(now), tentatives: 0 } })
    await journalTerrain(acces.controleur.tenantId, acces.controleur.id, acces.controleur.nom, 'TERRAIN_CODE_DEMANDE')
    const enseigne = await platformDb.brand.findUnique({ where: { id: acces.controleur.tenantId }, select: { name: true } })
    return tok({ prenom: acces.controleur.nom.split(' ')[0], telephone: masquer(acces.controleur.telephone), enseigne: enseigne?.name ?? '', minutes: CODE_MINUTES })
  })
}
