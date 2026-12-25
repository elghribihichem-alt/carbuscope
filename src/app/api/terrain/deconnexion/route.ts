/** POST /api/terrain/deconnexion — ferme la session de ce téléphone (le lien reste valable pour se reconnecter). */
import { platformDb } from '@/lib/db'
import { fermerSession, TERRAIN_COOKIE, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = () => thandle(async () => { await fermerSession(platformDb.terrainAcces, TERRAIN_COOKIE); return tok() })
