import { regieCtx } from '@/lib/regie/acces'
import { rhandle } from '@/lib/regie/envoi'
import { photoDeRegie } from '@/lib/regie/espace'
import { lirePhoto, reponsePhoto } from '@/lib/stockage'

export const dynamic = 'force-dynamic'
export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) => rhandle(async () => { const ctx = await regieCtx(), { id } = await params; return reponsePhoto(await photoDeRegie(ctx, id) ? await lirePhoto(ctx.tenantId, id) : null) })
