import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {calculationResponse} from '@/lib/calculations/http.server'
import {sensitivity,freshAnalysisActor} from '@/lib/calculations/analysis.server'
export const dynamic='force-dynamic'
export const POST=withMatrix((req:Request)=>calculationResponse(async()=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const body=z.object({id:z.string().min(1).max(150),version:z.number().int().positive(),key:z.string().min(1).max(64),values:z.array(z.number().finite()).min(3).max(9)}).strict().parse(await req.json());return NextResponse.json(await sensitivity(await freshAnalysisActor(actor),body),{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})}))
