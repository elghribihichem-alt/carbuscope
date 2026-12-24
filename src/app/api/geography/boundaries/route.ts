import {NextResponse} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {boundaryQuery} from '@/lib/administrative-contract'
import {administrativeBoundaries,districtBoundaries} from '@/lib/administrative-reference'
import {getSessionUser} from '@/lib/auth'
import {loadDistricts} from '@/lib/tenant/districts'
import {nomsEnseigne} from '@/lib/territoire/referentiel'
import {nommerZones} from '@/lib/territoire/zones'

export const dynamic='force-dynamic'
export const GET=withMatrix(async(req:Request)=>{
  const parsed=boundaryQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if(!parsed.success)return NextResponse.json({error:'Niveau ou code de gouvernorat invalide.'},{status:400})
  const actor=await getSessionUser()
  const data=parsed.data.level==='district'
    ? await districtBoundaries((await loadDistricts(actor)).districts)
    : await administrativeBoundaries(parsed.data.level,parsed.data.governorate)
  // Les contours portent les noms de l'enseigne (lot R4e) ; le code reste la clé de tous les écrans.
  const {noms}=await nomsEnseigne(actor?.role==='SUPER_ADMIN'?null:actor?.tenantId)
  const collection={...data.collection,features:data.collection.features.map(f=>({...f,properties:nommerZones([f.properties],noms)[0]}))}
  return NextResponse.json({...data,collection},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
})
