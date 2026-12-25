/** Ce que voit la régie (GET), sa réponse sur une face (POST), et la reprise d'un envoi pas encore traité (DELETE). */
import { regieCtx } from '@/lib/regie/acces'
import { lire, rhandle } from '@/lib/regie/envoi'
import { espaceRegie, repondreFace, reprendreDepot } from '@/lib/regie/espace'
import { reponseSchema } from '@/lib/suivi-affichage'
import { tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const GET = () => rhandle(async () => tok({ espace: await espaceRegie(await regieCtx()) }))
export const POST = (req: Request) => rhandle(async () => { const ctx = await regieCtx(); await repondreFace(ctx, lire(reponseSchema, await req.json().catch(() => null))); return tok() })
export const DELETE = (req: Request) => rhandle(async () => { const ctx = await regieCtx(); await reprendreDepot(ctx, new URL(req.url).searchParams.get('id') ?? ''); return tok() })
