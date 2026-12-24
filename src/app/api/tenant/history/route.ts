import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {auditFilter} from '@/lib/tenant/audit-query'
export const dynamic='force-dynamic'
export const GET=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor?.tenantId)return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const params=new URL(req.url).searchParams
 try{
  const snapshot=params.get('snapshot')??new Date().toISOString()
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(snapshot)||!Number.isFinite(Date.parse(snapshot)))return NextResponse.json({error:'Instantané invalide.'},{status:400})
  const where={AND:[auditFilter(params,actor.tenantId),{createdAt:{lte:new Date(snapshot)}}]},page=Number(params.get('page')??1)
  if(!Number.isInteger(page)||page<1||page>100000)return NextResponse.json({error:'Page invalide.'},{status:400})
  const [events,total,actors,types]=await platformDb.$transaction([
   platformDb.tenantDataAudit.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*30,take:30}),platformDb.tenantDataAudit.count({where}),
   platformDb.tenantDataAudit.findMany({where:{tenantId:actor.tenantId},distinct:['actorId'],select:{actorId:true,actorName:true}}),
   platformDb.tenantDataAudit.findMany({where:{tenantId:actor.tenantId},distinct:['entityType'],select:{entityType:true}}),
  ])
  return NextResponse.json({events,total,page,pageSize:30,actors,types:types.map(t=>t.entityType),snapshot})
 }catch(error){if(error instanceof Error&&/invalide|inversée|trop longue?/.test(error.message))return NextResponse.json({error:error.message},{status:400});throw error}
})
