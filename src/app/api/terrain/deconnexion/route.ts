/** POST /api/terrain/deconnexion — ferme la session de ce téléphone (le lien reste valable pour se reconnecter). */
import { cookies } from 'next/headers'
import { platformDb } from '@/lib/db'
import { TERRAIN_COOKIE, empreinte, jetonValide, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'

export async function POST() {
  return thandle(async () => {
    const store = await cookies(), raw = store.get(TERRAIN_COOKIE)?.value
    if (raw && jetonValide(raw)) await platformDb.terrainAcces.updateMany({ where: { sessionHash: empreinte(raw) }, data: { sessionHash: null, sessionExpireAt: null } })
    store.delete(TERRAIN_COOKIE)
    return tok()
  })
}
