import {NextRequest,NextResponse} from 'next/server'
import {z} from 'zod'
import {Prisma} from '@prisma/client'
import {db,platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns,campaignVisibility} from '@/lib/missions-v2/access'
export const dynamic='force-dynamic'
const campaignCreate=z.object({requestId:z.string().uuid(),title:z.string().trim().min(3).max(140),instructions:z.string().trim().max(2000).default('')}).strict()
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{const actor=missionActor(await getSessionUser()),page=z.coerce.number().int().min(1).max(10000).safeParse(req.nextUrl.searchParams.get('page')??1);if(!page.success)return NextResponse.json({error:'Page invalide.'},{status:400});const archives=req.nextUrl.searchParams.get('archives')==='1',where={...campaignVisibility(actor),...(archives?{}:{status:{not:'ARCHIVED'}})},[campaigns,total]=await db.$transaction([db.missionCampaignV2.findMany({where,select:{id:true,title:true,status:true,version:true,createdAt:true,updatedAt:true},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page.data-1)*20,take:20}),db.missionCampaignV2.count({where})]);return NextResponse.json({campaigns,total,page:page.data,pageSize:20})}))
export const POST=withMatrix(withTenantErrors(async(req:NextRequest)=>{const actor=missionActor(await getSessionUser());if(!managesCampaigns(actor))return NextResponse.json({error:'Le droit Missions / Administrer est requis pour préparer une campagne V2.'},{status:403});const p=campaignCreate.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Brouillon invalide : titre, consignes et identifiant de requête attendus.'},{status:400});
 const key={tenantId:actor.tenantId,requestId:p.data.requestId};const old=await db.missionCampaignV2.findFirst({where:key});if(old){if(old.createdBy!==actor.id||old.title!==p.data.title||old.instructions!==p.data.instructions)return NextResponse.json({error:'Cet identifiant de requête a déjà été utilisé.'},{status:409});return NextResponse.json({campaign:old,replayed:true})}
 // Explicit tenant-bound transaction: child FK checks must see the uncommitted parent.
 try{const campaign=await platformDb.$transaction(async tx=>{const row=await tx.missionCampaignV2.create({data:{tenantId:actor.tenantId,createdBy:actor.id,...p.data}});await tx.missionMemberV2.create({data:{tenantId:actor.tenantId,campaignId:row.id,userId:actor.id,role:'MANAGER'}});await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:row.id,actorId:actor.id,action:'DRAFT_CREATED',payload:{title:row.title,version:row.version}}});return row});return NextResponse.json({campaign},{status:201})}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')return NextResponse.json({error:'Requête concurrente : relancez avec le même identifiant.'},{status:409});throw e}
}))

