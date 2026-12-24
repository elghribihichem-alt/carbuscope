import {NextResponse,type NextRequest} from 'next/server'
import {z} from 'zod'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {requireMedia} from '../../_lib'
import {loadUrbanPark} from '@/lib/media/urban-reference'
import {urbanCsv,urbanSelection} from '@/lib/media/urban-park'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const guard=await requireMedia(req);if('error'in guard)return guard.error
 const parsed=z.object({ids:z.array(z.string().min(1).max(150)).min(1).max(5000).refine(ids=>new Set(ids).size===ids.length)}).strict().safeParse(await req.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'Sélection de faces invalide.'},{status:400})
 const rows=await loadUrbanPark(guard.ctx)
 if(urbanSelection(rows,parsed.data.ids).length!==parsed.data.ids.length)return NextResponse.json({error:'Une face est absente ou hors de votre périmètre.'},{status:403})
 return new Response(urbanCsv(rows,parsed.data.ids),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-parc-urbain.csv"','Cache-Control':'private, no-store'}})
}))
