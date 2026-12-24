import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {authorizedReviewFilter,basicStation,ownReviewStations} from '@/lib/tenant/reputation'
export const dynamic='force-dynamic'
export const GET=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 let where;try{where=await authorizedReviewFilter(new URL(req.url).searchParams,actor)}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Filtre invalide.'},{status:400})}
 const rows=await platformDb.review.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],take:10001,include:{station:{select:{code:true,name:true,gouvernorat:true}}}})
 if(rows.length>10000)return NextResponse.json({error:'Réduisez la période : maximum 10 000 avis par export.'},{status:422})
 const effective=new Map((await ownReviewStations(actor)).map(s=>[s.id,basicStation(s)])),lieu=(r:typeof rows[number])=>effective.get(r.stationId)
 const cell=(s:string)=>'"'+(/^[\s]*[=+@-]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"'
 const csv='\ufeff'+[['id','date','station','code','gouvernorat','code gouvernorat','délégation','code délégation','auteur','note','commentaire','réponse','répondu par','date réponse'].join(';'),...rows.map(r=>[r.id,r.createdAt.toISOString(),lieu(r)?.name??r.station.name,lieu(r)?.code??r.station.code,lieu(r)?.gouvernorat??r.station.gouvernorat,lieu(r)?.governorateCode??'',lieu(r)?.delegation??'',lieu(r)?.delegationCode??'',r.author,String(r.rating),r.comment,r.replyText??'',r.repliedBy??'',r.repliedAt?.toISOString()??''].map(cell).join(';'))].join('\r\n')
 return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="black-baril-avis.csv"','Cache-Control':'private, no-store'}})
})
