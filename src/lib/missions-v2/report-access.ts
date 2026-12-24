import {db} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {managesCampaigns} from './access'
import {canReviewReport} from './report-contract'
export async function reportRights(actor:SessionUser&{tenantId:string},campaignId:string){
 const member=await db.missionMemberV2.findFirst({where:{tenantId:actor.tenantId,campaignId,userId:actor.id}})
 const role=member?.role??null
 return {read:managesCampaigns(actor)||role==='MANAGER'||role==='REVIEWER',review:canReviewReport(actor.matrix?.permissions.missions??[],role)}
}
