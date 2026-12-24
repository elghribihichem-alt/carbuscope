import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {allows} from '@/lib/tenant/matrix-policy'
import {defaultIntelligenceFilters,intelligenceFilters} from '@/lib/intelligence'
import {reputationWorkspace} from '@/lib/tenant/reputation'
import {intelligenceCases,caseMembers} from '@/lib/tenant/intelligence-cases'
import {fieldIntelligence} from '@/lib/tenant/field-intelligence'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 const p=new URL(req.url).searchParams,d=defaultIntelligenceFilters(),f=intelligenceFilters.safeParse({...d,from:p.get('from')??d.from,to:p.get('to')??d.to,district:p.get('district')??'all',governorate:p.get('gouvernorat')??'all',delegationKey:p.get('delegationKey')??'all'})
 if(!f.success||[...p.keys()].some(k=>!['from','to','district','gouvernorat','delegationKey'].includes(k)))return NextResponse.json({error:'Filtres de période ou de territoire invalides.'},{status:400})
 const [reputation,cases,members,field]=await Promise.all([allows(actor.matrix,'reviews')?reputationWorkspace(actor,f.data):null,intelligenceCases(actor),caseMembers(actor),fieldIntelligence(actor,f.data)])
 return NextResponse.json({reputation,cases,members,field,filters:f.data,permissions:{reviews:allows(actor.matrix,'reviews'),watch:allows(actor.matrix,'watch'),reviewExport:allows(actor.matrix,'reviews','export'),watchExport:allows(actor.matrix,'watch','export')},loadedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
