import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {platformDb} from '@/lib/db'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {scopedReply} from '@/lib/tenant/reputation'
export const dynamic='force-dynamic'
async function mutate(req:Request,{params}:{params:Promise<{id:string}>}){
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 const {id}=await params,remove=req.method==='DELETE',body=remove?null:await req.json().catch(()=>null),text=typeof body?.text==='string'?body.text.trim():''
 if(!remove&&(text.length<10||text.length>600))return NextResponse.json({error:'Réponse attendue entre 10 et 600 caractères.'},{status:400})
 const result=await platformDb.$transaction(async tx=>{
  const before=await scopedReply(tx,actor,id,remove?'delete':'update');if(!before)return {missing:true} as const
  const at=new Date(),data={replyText:remove?null:text,repliedAt:remove?null:at,repliedBy:remove?null:actor.name}
  const changed=await tx.review.updateMany({where:{id,moderationHidden:false,replyText:before.replyText,repliedAt:before.repliedAt},data});if(changed.count!==1)return {conflict:true} as const
  if(before.station.brandId)await tx.tenantDataAudit.create({data:{tenantId:before.station.brandId,actorId:actor.id,actorName:actor.name,entityType:'REVIEW_REPLY',entityId:id,action:remove?'DELETE':before.replyText?'UPDATE':'CREATE',before:{replyText:before.replyText,repliedAt:before.repliedAt?.toISOString()??null,repliedBy:before.repliedBy},after:{...data,repliedAt:data.repliedAt?.toISOString()??null}}})
  return {reply:{reviewId:id,...data,repliedAt:data.repliedAt?.toISOString()??null}}
 })
 if('missing'in result)return NextResponse.json({error:'Avis introuvable dans votre périmètre.'},{status:404})
 if('conflict'in result)return NextResponse.json({error:'La réponse a changé. Actualisez les avis.'},{status:409})
 return NextResponse.json(remove?{ok:true,reviewId:id}:result)
}
export const POST=withMatrix(withTenantErrors(mutate))
export const DELETE=withMatrix(withTenantErrors(mutate))
