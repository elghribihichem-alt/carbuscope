import {NextResponse,type NextRequest} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {requireMedia} from '../_lib'
import {loadUrbanPark} from '@/lib/media/urban-reference'
import {loadDistricts,districtFor} from '@/lib/tenant/districts'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const guard=await requireMedia(req);if('error'in guard)return guard.error
 const data=await loadUrbanPark(guard.ctx),{districts}=await loadDistricts(guard.ctx.user),supports=data.map(p=>({...p,district:districtFor(districts,p.governorateCode??p.governorat)}))
 return NextResponse.json({supports,districts,provenance:supports.some(p=>p.source.kind==='FIELD')?'FIELD_AND_LEGACY':'UNVERIFIED',note:'Les relevés transmis restent distincts du catalogue historique ; la date de livraison ne remplace pas la date de relevé.'},{headers:{'Cache-Control':'private, no-store'}})
}))
