import type {Prisma} from '@prisma/client'
import type {SessionUser} from '@/lib/types'
import {managesCampaigns} from './access'
/** Match reportRights.read, not agent visibility. A competing station never
 * changes ownership of the commissioning tenant's field observations. */
export function surveyReadScope(actor:SessionUser&{tenantId:string},stationId:string):Prisma.MissionVisitV2WhereInput {
 return {tenantId:actor.tenantId,stationId,status:'VALIDATED',...(managesCampaigns(actor)?{}:{campaign:{members:{some:{tenantId:actor.tenantId,userId:actor.id,role:{in:['MANAGER','REVIEWER']}}}}})}
}
