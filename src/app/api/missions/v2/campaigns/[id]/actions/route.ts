import {NextRequest,NextResponse} from 'next/server'
import {z} from 'zod'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor,managesCampaigns} from '@/lib/missions-v2/access'
import {campaignForm,persistCampaignForm} from '@/lib/missions-v2/template-storage'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{
 const actor=missionActor(await getSessionUser());if(!managesCampaigns(actor))return NextResponse.json({error:'Pilotage Missions requis.'},{status:403})
 const p=z.object({action:z.enum(['duplicate','archive','restore','cancel','close']),version:z.number().int().positive()}).strict().safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Action invalide.'},{status:400})
 const id=(await c.params).id,{action,version}=p.data
 try{const campaign=await platformDb.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "MissionCampaignV2" WHERE id=${id} AND "tenantId"=${actor.tenantId} FOR UPDATE`
  const row=await tx.missionCampaignV2.findFirst({where:{id,tenantId:actor.tenantId}});if(!row)throw Error('NOT_FOUND');if(row.version!==version)throw Error('CONFLICT')
  const visits=await tx.missionVisitV2.findMany({where:{tenantId:actor.tenantId,campaignId:id,status:{not:'CANCELLED'}}})
  if(action==='duplicate'){
   const copy=await tx.missionCampaignV2.create({data:{tenantId:actor.tenantId,createdBy:actor.id,title:('Copie — '+row.title).slice(0,140),instructions:row.instructions,requestId:crypto.randomUUID()}})
   await tx.missionMemberV2.create({data:{tenantId:actor.tenantId,campaignId:copy.id,userId:actor.id,role:'MANAGER'}})
   if(visits.length)await tx.missionVisitV2.createMany({data:visits.map(v=>({tenantId:actor.tenantId,campaignId:copy.id,stationId:v.stationId,stationSnapshot:v.stationSnapshot as object,status:'UNASSIGNED'}))})
   await persistCampaignForm(tx,actor.tenantId,copy.id,await campaignForm(actor.tenantId,id,tx))
   await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:copy.id,actorId:actor.id,action:'DRAFT_DUPLICATED',payload:{sourceId:id,stations:visits.length}}});return copy
  }
  if(action==='archive'&&row.status!=='DRAFT'||action==='restore'&&row.status!=='ARCHIVED'||action==='cancel'&&row.status!=='LAUNCHED'||action==='close'&&row.status!=='LAUNCHED')throw Error('STATE')
  if(action==='cancel'&&visits.some(v=>!['ASSIGNED','UNASSIGNED'].includes(v.status)))throw Error('STARTED')
  if(action==='close'&&visits.some(v=>!['VALIDATED','NOT_COMPLETED'].includes(v.status)))throw Error('UNFINISHED')
  const status=action==='archive'?'ARCHIVED':action==='restore'?'DRAFT':action==='cancel'?'CANCELLED':'CLOSED'
  await tx.missionCampaignV2.updateMany({where:{tenantId:actor.tenantId,id,version},data:{status,version:{increment:1}}})
  if(action==='cancel')await tx.missionVisitV2.updateMany({where:{tenantId:actor.tenantId,campaignId:id,status:{in:['ASSIGNED','UNASSIGNED']}},data:{status:'CANCELLED',version:{increment:1}}})
  await tx.missionEventV2.create({data:{tenantId:actor.tenantId,campaignId:id,actorId:actor.id,action:'CAMPAIGN_'+status,payload:{from:row.status,to:status,version:version+1}}})
  return tx.missionCampaignV2.findFirstOrThrow({where:{tenantId:actor.tenantId,id}})
 },{timeout:15000});return NextResponse.json({campaign})}catch(e){const code=e instanceof Error?e.message:'';if(['NOT_FOUND','CONFLICT','STATE','STARTED','UNFINISHED'].includes(code))return NextResponse.json({error:({NOT_FOUND:'Mission introuvable.',CONFLICT:'La mission a changé. Rechargez-la.',STATE:'Action incompatible avec l’état de la mission.',STARTED:'Une visite a déjà commencé : annulation globale indisponible pour préserver les contrôles engagés.',UNFINISHED:'Toutes les visites doivent être validées ou non exécutées avant clôture.'} as Record<string,string>)[code]},{status:code==='NOT_FOUND'?404:409});throw e}
}))
