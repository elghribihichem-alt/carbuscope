import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {calculationResponse} from '@/lib/calculations/http.server'
import {readCalculation} from '@/lib/calculations/repository.server'
export const dynamic='force-dynamic'
export const GET=withMatrix((req:Request)=>calculationResponse(async()=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const p=new URL(req.url).searchParams,id=z.string().min(1).max(150).parse(p.get('id'));if([...p.keys()].some(k=>k!=='id'))return NextResponse.json({error:'Paramètre inattendu.'},{status:400});const data=await readCalculation(actor,id,'EXPORT');return new NextResponse(JSON.stringify({title:'BLACK BARIL · Scénario de calcul',exportedAt:new Date().toISOString(),...data},null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-scenario.json"','Cache-Control':'private, no-store',Vary:'Cookie'}})}))
