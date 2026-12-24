import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {allows} from '@/lib/tenant/matrix-policy'
import {reputationWorkspace} from '@/lib/tenant/reputation'
import {fieldIntelligence} from '@/lib/tenant/field-intelligence'
import {buildCrossRows,filterCrossRows,comparisonQuery,CROSS_THEMES} from '@/lib/intelligence-comparison'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor||!['reviews','watch','missions'].every(m=>allows(actor.matrix,m as 'reviews'|'watch'|'missions','export')))return NextResponse.json({error:'Les droits d’export Réputation, Veille et Missions sont requis.'},{status:403})
 let query:ReturnType<typeof comparisonQuery>;try{query=comparisonQuery(new URL(req.url).searchParams)}catch{return NextResponse.json({error:'Filtres ou seuils de rapprochement invalides.'},{status:400})}
 const [reputation,field]=await Promise.all([reputationWorkspace(actor,query.filters),fieldIntelligence(actor,query.filters)])
 const ownIds=new Set(reputation.perStation.map(s=>s.stationId)),rows=filterCrossRows(buildCrossRows(reputation.stations.filter(s=>ownIds.has(s.id)),reputation.criterionEvidence,field.reports,query.theme,query.policy),query.selection)
 return new NextResponse(JSON.stringify({title:'BLACK BARIL · Analyse croisée',method:'INTELLIGENCE-CROSS-1',generatedAt:new Date().toISOString(),tenant:actor.brandName,filters:query.filters,selection:query.selection,theme:{id:query.theme,...CROSS_THEMES[query.theme]},policy:query.policy,timeZone:'Africa/Tunis',timeBasis:'Dates de réception des avis et rapports, distinctes des dates d’expérience ou d’observation',sources:{clients:{origin:'Application grand public',scale:5},terrain:{origin:'Contrôles des agents de l’enseigne validés dans Missions',scale:10}},limitations:'Stations du réseau connecté uniquement. Aucune conversion des échelles ni pondération commune. Les seuils exploratoires orientent l’examen ; une divergence n’établit aucune causalité. Les réponses qualitatives restent qualitatives.',rows},null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-analyse-croisee.json"','Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
