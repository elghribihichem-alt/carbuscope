/** POST /api/terrain/conditions — { version } : acceptation des conditions (date et version gardées, journal). */
import { platformDb } from '@/lib/db'
import { CONDITIONS_VERSION } from '@/lib/terrain/conditions'
import { journalTerrain, terrainCtx, tfail, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  return thandle(async () => {
    const { controleur: c } = await terrainCtx({ conditions: false })
    const body = await req.json().catch(() => null) as { version?: unknown } | null
    if (body?.version !== CONDITIONS_VERSION) return tfail(409, 'Les conditions ont changé : relisez-les avant d’accepter.')
    const now = new Date()
    await platformDb.terrainControleur.update({ where: { id: c.id }, data: { consentementAt: now, consentementVersion: CONDITIONS_VERSION } })
    await journalTerrain(c.tenantId, c.id, c.nom, 'TERRAIN_CONDITIONS_ACCEPTEES', { version: CONDITIONS_VERSION })
    return tok({ accepteesLe: now.toISOString() })
  })
}
