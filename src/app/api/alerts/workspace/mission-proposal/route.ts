import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {watchWorkspace} from '@/lib/tenant/watch-workspace'
import {canPrepareWatchMission,makeWatchIntent} from '@/lib/missions-v2/watch-handoff'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!canPrepareWatchMission(actor))return NextResponse.json({error:'Accès à la préparation Missions non autorisé.'},{status:403})
 const params=new URL(req.url).searchParams,parsed=z.array(z.string().min(1).max(150)).min(1).max(20).refine(ids=>new Set(ids).size===ids.length).safeParse(params.getAll('id'))
 if(!parsed.success||[...params.keys()].some(key=>key!=='id'))return NextResponse.json({error:'Sélectionnez entre un et vingt dossiers distincts.'},{status:400})
 const state=await watchWorkspace(actor),events=parsed.data.map(id=>state.events.find(e=>e.id===id&&!e.archived))
 if(events.some(e=>!e))return NextResponse.json({error:'Un dossier est absent du périmètre courant.'},{status:404})
 try{return NextResponse.json({intent:makeWatchIntent(events.filter(e=>e!==undefined),actor)},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Proposition impossible.'},{status:400})}
}))
