import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {allows} from '@/lib/tenant/matrix-policy'
import {defaultIntelligenceFilters,intelligenceFilters} from '@/lib/intelligence'
import {fieldIntelligence} from '@/lib/tenant/field-intelligence'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor||!allows(actor.matrix,'watch','export')||!allows(actor.matrix,'missions','export'))return NextResponse.json({error:'Les droits d’export Veille et Missions sont requis.'},{status:403})
 const p=new URL(req.url).searchParams,d=defaultIntelligenceFilters(),f=intelligenceFilters.safeParse({...d,from:p.get('from')??d.from,to:p.get('to')??d.to,district:p.get('district')??'all',governorate:p.get('gouvernorat')??'all',delegationKey:p.get('delegationKey')??'all'})
 if(!f.success||[...p.keys()].some(k=>!['from','to','district','gouvernorat','delegationKey'].includes(k)))return NextResponse.json({error:'Filtres invalides.'},{status:400})
 const data=await fieldIntelligence(actor,f.data)
 return new NextResponse(JSON.stringify({title:'BLACK BARIL · Veille terrain',generatedAt:new Date().toISOString(),tenant:actor.brandName,filters:f.data,source:'Rapports de contrôles d’agents, validés dans Missions',timeZone:'Africa/Tunis',periodBasis:'Date de réception du rapport',ratingScale:10,limitations:'Observations accessibles dans votre périmètre. Les notes citoyennes sur 5 sont exclues de cet export.',...data},null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-veille-terrain.json"','Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
