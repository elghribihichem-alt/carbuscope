import { regieCtx } from '@/lib/regie/acces'
import { lireEnvoi, rhandle } from '@/lib/regie/envoi'
import { proposerFace } from '@/lib/regie/espace'
import { propositionSchema } from '@/lib/suivi-affichage'
import { tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = (req: Request) => rhandle(async () => { const ctx = await regieCtx(), { data, photo } = await lireEnvoi(req, propositionSchema); return tok({ id: await proposerFace(ctx, data, photo) }) })
