import {platformDb} from '@/lib/db'
import {requestCatalog} from './request-cache'
import {assessmentSchema,classificationConfigSchema,DEFAULT_CLASSIFICATION,classify,type StationClassification} from '@/lib/station-classification'
import type {SessionUser} from '@/lib/types'
export async function classificationConfig(actor:SessionUser|null){
 const row=actor?.tenantId?await platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'CLASSIFICATION_CONFIG',entityId:'default'}}}):null
 const parsed=classificationConfigSchema.safeParse(row?.values)
 return {config:parsed.success?parsed.data:DEFAULT_CLASSIFICATION,version:row?.version??0}
}
export async function stationClassifications(actor:SessionUser|null):Promise<Map<string,StationClassification>>{
 if(!actor?.tenantId)return new Map()
 const tenantId=actor.tenantId
 return requestCatalog('classification:'+tenantId,async()=>{
  const [{config,version},rows]=await Promise.all([classificationConfig(actor),platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:'STATION_ASSESSMENT'}})])
  const result=new Map<string,StationClassification>()
  for(const row of rows){const value=row.values as Record<string,unknown>,parsed=assessmentSchema.safeParse(value.assessment);if(parsed.success)result.set(row.entityId,{...classify(parsed.data,config),assessedAt:parsed.data.observedAt,assessedBy:typeof value.assessedBy==='string'?value.assessedBy:'',configVersion:version})}
  return result
 })
}
