import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {intelligenceCases} from '@/lib/tenant/intelligence-cases'
import {allows} from '@/lib/tenant/matrix-policy'
import type {WatchMissionIntent} from '@/lib/missions-v2/watch-handoff'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 if(!actor.tenantId||!allows(actor.matrix,'missions','manage')||!allows(actor.matrix,'missions','update'))return NextResponse.json({error:'Droits Missions / Administrer et Modifier requis.'},{status:403})
 const params=new URL(req.url).searchParams,ids=z.array(z.string().min(1).max(150)).min(1).max(20).refine(v=>new Set(v).size===v.length).safeParse(params.getAll('id'));if(!ids.success||[...params.keys()].some(k=>k!=='id'))return NextResponse.json({error:'Sélection de dossiers invalide.'},{status:400})
 const visible=await intelligenceCases(actor),records=ids.data.map(id=>visible.find(c=>c.id===id));if(records.some(c=>!c||!c.permissions.prepare))return NextResponse.json({error:'Un dossier est indisponible ou ne permet pas cette préparation.'},{status:404})
 const cases=records.filter(c=>c!==undefined),stations=[...new Set(cases.map(c=>c.input.stationId))]
 const identifiers='Références des dossiers : '+cases.map(c=>c.id).join(', ')+'.\n'
 const intent:WatchMissionIntent={source:'INTELLIGENCE_CASE',tenantId:actor.tenantId,userId:actor.id,matrixRevision:actor.matrix!.revision,createdAt:new Date().toISOString(),caseIds:ids.data,eventIds:[],stationIds:stations,title:`Contrôle de suivi · ${stations.length} station(s)`,instructions:(identifiers+'Vérifier les sujets signalés dans les dossiers suivants. Les avis sont des perceptions à examiner ; les constats restent soumis à validation.\n'+cases.map(c=>`Dossier ${c.id} — ${c.input.title}. Thème : ${c.input.theme}.`).join('\n')).slice(0,2000)}
 return NextResponse.json({intent},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
