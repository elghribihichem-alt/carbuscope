/** GET /api/terrain/moi — qui suis-je : prénom, enseigne, conditions (texte, version, acceptées ou non). */
import { platformDb } from '@/lib/db'
import { CONDITIONS, CONDITIONS_VERSION } from '@/lib/terrain/conditions'
import { terrainCtx, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'

export async function GET() {
  return thandle(async () => {
    const { controleur: c } = await terrainCtx({ conditions: false })
    const enseigne = await platformDb.brand.findUnique({ where: { id: c.tenantId }, select: { name: true } })
    const aJour = !!c.consentementAt && c.consentementVersion === CONDITIONS_VERSION
    return tok({ nom: c.nom, prenom: c.nom.split(' ')[0], enseigne: enseigne?.name ?? '', conditions: { version: CONDITIONS_VERSION, acceptees: aJour, accepteesLe: c.consentementAt?.toISOString() ?? null, sections: CONDITIONS } })
  })
}
