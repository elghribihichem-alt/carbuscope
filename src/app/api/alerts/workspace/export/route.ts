import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {watchWorkspace} from '@/lib/tenant/watch-workspace'
import {filtersSchema,selectEvents} from '@/lib/watch-workspace'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:Request)=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const body=await req.json().catch(()=>null),state=await watchWorkspace(actor);let report:unknown
 if(body?.reportId){const found=state.reports.find(r=>r.id===body.reportId);if(!found)return NextResponse.json({error:'Rapport introuvable.'},{status:404});report=found}
 else{const parsed=filtersSchema.safeParse(body?.filters);if(!parsed.success)return NextResponse.json({error:'Filtres invalides.'},{status:400});let events=selectEvents(state.events,parsed.data,state.reference.districts);if(body.ids!==undefined){if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>2000||body.ids.some((id:unknown)=>typeof id!=='string'||!events.some(e=>e.id===id)))return NextResponse.json({error:'Sélection hors périmètre ou invalide.'},{status:400});events=events.filter(e=>body.ids.includes(e.id))}report={title:'BLACK BARIL · Veille concurrentielle',generatedAt:new Date().toISOString(),filters:parsed.data,referenceVersion:state.reference.version,events,method:'Dossiers privés du tenant. Vérification et traitement distincts. Aucun événement de démonstration inclus.'}}
 return new NextResponse(JSON.stringify(report,null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-veille.json"','Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
