import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {allows} from '@/lib/tenant/matrix-policy'
import {defaultIntelligenceFilters,intelligenceFilters} from '@/lib/intelligence'
import {reputationWorkspace} from '@/lib/tenant/reputation'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor||!allows(actor.matrix,'reviews','export'))return NextResponse.json({error:'Droit d’export Avis requis.'},{status:403})
 const p=new URL(req.url).searchParams,d=defaultIntelligenceFilters(),f=intelligenceFilters.safeParse({...d,from:p.get('from')??d.from,to:p.get('to')??d.to,district:p.get('district')??'all',governorate:p.get('gouvernorat')??'all',delegationKey:p.get('delegationKey')??'all'})
 if(!f.success||[...p.keys()].some(k=>!['from','to','district','gouvernorat','delegationKey'].includes(k)))return NextResponse.json({error:'Filtres invalides.'},{status:400})
 const data=await reputationWorkspace(actor,f.data),names=new Map(data.stations.map(s=>[s.id,s]))
 return new NextResponse(JSON.stringify({title:'BLACK BARIL · Analyse de réputation',generatedAt:new Date().toISOString(),tenant:actor.brandName,timeZone:'Africa/Tunis',filters:f.data,scope:data.scopeLabel,method:data.cohort.method,limitations:'Avis de répondants, sans extrapolation à la population. AUTRES est anonyme ; seuils appliqués par mois et critère. Notes historiques citoyennes sur 5.',cohort:data.cohort,stations:data.perStation.map(s=>({...s,station:names.get(s.stationId)}))},null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-reputation.json"','Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
