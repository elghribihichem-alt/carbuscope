import {platformDb} from '@/lib/db'
import type {Prisma} from '@prisma/client'
import type {MissionTemplate} from './templates'
const entityType='MISSION_FORM_SNAPSHOT'
export async function campaignForm(tenantId:string,campaignId:string,client:Pick<Prisma.TransactionClient,'tenantCatalogValue'>=platformDb){
 const record=await client.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId,entityType,entityId:campaignId}}}),value=record?.values
 return value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.id==='string'&&Array.isArray(value.questions)?value as unknown as MissionTemplate:null
}
export async function persistCampaignForm(tx:Prisma.TransactionClient,tenantId:string,campaignId:string,template:MissionTemplate|null){
 const key={tenantId,entityType,entityId:campaignId},values:Prisma.InputJsonValue=template?template as unknown as Prisma.InputJsonValue:{}
 await tx.tenantCatalogValue.upsert({where:{tenantId_entityType_entityId:key},create:{...key,kind:'PRIVATE',values},update:{values,version:{increment:1}}})
}
