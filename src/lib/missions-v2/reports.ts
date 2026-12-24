import type {Prisma} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {VisitReport} from './report-contract'
export {reportDraftInput,reportSubmitInput,checkReportAnswers,type VisitReport} from './report-contract'

export const REPORT_ENTITY='MISSION_VISIT_REPORT'
export async function readVisitReport(tenantId:string,visitId:string,client:Pick<Prisma.TransactionClient,'tenantCatalogValue'>=platformDb):Promise<VisitReport|null>{
 const record=await client.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId,entityType:REPORT_ENTITY,entityId:visitId}}})
 const value=record?.values
 return value&&typeof value==='object'&&!Array.isArray(value)&&Array.isArray(value.answers)&&value.template&&typeof value.template==='object'?value as unknown as VisitReport:null
}
export async function persistVisitReport(tx:Prisma.TransactionClient,tenantId:string,visitId:string,report:VisitReport){
 const key={tenantId,entityType:REPORT_ENTITY,entityId:visitId},values=report as unknown as Prisma.InputJsonValue
 await tx.tenantCatalogValue.upsert({where:{tenantId_entityType_entityId:key},create:{...key,kind:'PRIVATE',values},update:{values,version:{increment:1}}})
}
