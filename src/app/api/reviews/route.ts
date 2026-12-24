import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextRequest, NextResponse } from "next/server"
import { platformDb, db } from "@/lib/db"
import {getSessionUser} from '@/lib/auth'
import {authorizedReviewFilter,basicStation,ownReviewStations} from '@/lib/tenant/reputation'

export const dynamic = "force-dynamic"

async function matrixHandleGET(req: NextRequest) {
  const stationId = req.nextUrl.searchParams.get("stationId")
  if (!stationId||req.nextUrl.searchParams.has('page')||req.nextUrl.searchParams.has('from')){
    const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
    try{
      const params=req.nextUrl.searchParams,where=await authorizedReviewFilter(params,actor),page=Number(params.get('page')??1)
      if(!Number.isInteger(page)||page<1||page>100000)return NextResponse.json({error:'Page invalide.'},{status:400})
      const [[reviews,total,critical,pending],stations]=await Promise.all([platformDb.$transaction([
        platformDb.review.findMany({where,orderBy:params.get('sort')==='urgent'?[{rating:'asc'},{createdAt:'desc'},{id:'desc'}]:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*20,take:20,include:{station:{select:{id:true,name:true,code:true,gouvernorat:true}}}}),
        platformDb.review.count({where}),platformDb.review.count({where:{AND:[where,{rating:{lte:2},replyText:null}]}}),platformDb.review.count({where:{AND:[where,{replyText:null}]}}),
        ]),ownReviewStations(actor)])
      const effective=new Map(stations.map(s=>[s.id,basicStation(s)])),gouvernorats=[...new Set([...effective.values()].map(s=>s.gouvernorat))].sort()
      return NextResponse.json({reviews:reviews.map(r=>{const s=effective.get(r.stationId);return {...r,station:s?{id:s.id,name:s.name,code:s.code,gouvernorat:s.gouvernorat}:r.station}}),total,page,pageSize:20,critical,pending,gouvernorats},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
    }catch(error){if(error instanceof Error&&/invalide|inversée|trop longue/.test(error.message))return NextResponse.json({error:error.message},{status:400});throw error}
  }
  const actor=await getSessionUser();if(actor&&actor.role!=='SUPER_ADMIN'&&!(await ownReviewStations(actor)).some(s=>s.id===stationId))return NextResponse.json({error:'Station introuvable dans votre périmètre.'},{status:404})
  const summary=await platformDb.station.findUnique({where:{id:stationId},select:{rating:true,reviewsCount:true}})
  const reviews = await db.review.findMany({
    where: { stationId },
    orderBy: { createdAt: "desc" },
    take: 30,
  })
  return NextResponse.json({
    summary,
    reviews: reviews.map(r => ({
      id: r.id, stationId: r.stationId, author: r.author, rating: r.rating, comment: r.comment,
      criteria: r.criteria as Record<string, number> | null, createdAt: r.createdAt.toISOString(),
      replyText: r.replyText, repliedAt: r.repliedAt?.toISOString() ?? null, repliedBy: r.repliedBy,
    })),
  })
}

async function matrixHandlePOST() {return NextResponse.json({error:"Utilisez le parcours citoyen et son profil dédié pour envoyer un avis.",replacement:"/api/citizen"},{status:410})}

export const GET=withMatrix(matrixHandleGET)

export const POST=withMatrix(matrixHandlePOST)
