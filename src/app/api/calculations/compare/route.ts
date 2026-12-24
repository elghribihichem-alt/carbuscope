import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {calculationResponse} from '@/lib/calculations/http.server'
import {compareCalculations,freshAnalysisActor} from '@/lib/calculations/analysis.server'
export const dynamic='force-dynamic'
export const POST=withMatrix((req:Request)=>calculationResponse(async()=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const body=z.object({ids:z.array(z.string().min(1).max(150)).min(2).max(6).refine(ids=>new Set(ids).size===ids.length,'Scénarios répétés.')}).strict().parse(await req.json());return NextResponse.json(await compareCalculations(await freshAnalysisActor(actor),body.ids),{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})}))
