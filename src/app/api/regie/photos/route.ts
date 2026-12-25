import { regieCtx } from '@/lib/regie/acces'
import { lireEnvoi, rhandle } from '@/lib/regie/envoi'
import { deposerPhoto } from '@/lib/regie/espace'
import { photoSchema } from '@/lib/suivi-affichage'
import { TerrainError, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = (req: Request) => rhandle(async () => {
  const ctx = await regieCtx(), { data, photo } = await lireEnvoi(req, photoSchema)
  if (!photo) throw new TerrainError(400, 'Choisissez une photo.')
  return tok({ id: await deposerPhoto(ctx, data, photo) })
})
