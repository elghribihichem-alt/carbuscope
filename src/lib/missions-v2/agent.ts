import {z} from 'zod'
import {db} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
export const snapshotStation=z.object({id:z.string(),code:z.string(),name:z.string(),brandId:z.string().nullable(),brand:z.string(),governorat:z.string(),delegation:z.string(),lat:z.number(),lng:z.number()})
export function assignedVisitWhere(actor:SessionUser&{tenantId:string}){return {tenantId:actor.tenantId,assigneeId:actor.id,campaign:{status:{not:'ARCHIVED' as const}},status:{not:'CANCELLED'}}}
export const agentCampaignSelect={id:true,title:true,instructions:true,status:true,dateStart:true,dateEnd:true,version:true} as const
export async function assignedVisit(actor:SessionUser&{tenantId:string},id:string){
 const visit=await db.missionVisitV2.findFirst({where:{...assignedVisitWhere(actor),id}})
 if(!visit)return null
 const campaign=await db.missionCampaignV2.findFirst({where:{id:visit.campaignId,tenantId:actor.tenantId},select:agentCampaignSelect})
 return campaign?{...visit,campaign}:null
}
export function agentVisitDto(row:NonNullable<Awaited<ReturnType<typeof assignedVisit>>>){const station=snapshotStation.safeParse(row.stationSnapshot);return {id:row.id,status:row.status,version:row.version,station:station.success?station.data:null,campaign:row.campaign}}
