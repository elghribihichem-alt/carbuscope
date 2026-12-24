import {NextResponse} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {locationQuery} from '@/lib/administrative-contract'
import {locateAdministrativeArea} from '@/lib/administrative-reference'
import {getSessionUser} from '@/lib/auth'
import {nomsEnseigne} from '@/lib/territoire/referentiel'
import {nommerZones} from '@/lib/territoire/zones'

export const dynamic='force-dynamic'
export const GET=withMatrix(async(req:Request)=>{
  const parsed=locationQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if(!parsed.success)return NextResponse.json({error:'Latitude et longitude valides requises.'},{status:400})
  const data=await locateAdministrativeArea(parsed.data.lat,parsed.data.lng)
  const actor=await getSessionUser()
  const {noms}=await nomsEnseigne(actor?.role==='SUPER_ADMIN'?null:actor?.tenantId)
  return NextResponse.json({...data,governorates:nommerZones(data.governorates,noms),delegations:nommerZones(data.delegations,noms)},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
})
