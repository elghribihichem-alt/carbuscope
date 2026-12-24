import {platformDb} from '@/lib/db'
import type {Prisma} from '@prisma/client'
import {missionTemplates,type MissionTemplate} from './templates'
import type {LibraryKind} from './library-contract'
export const libraryEntity=(kind:LibraryKind)=>({teams:'MISSION_TEAM',agents:'MISSION_AGENT',forms:'MISSION_TEMPLATE'}[kind])
export async function libraryRows(tenantId:string,kind:LibraryKind){return platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:libraryEntity(kind)},orderBy:{createdAt:'asc'},take:1000})}
export async function availableTemplates(tenantId:string):Promise<MissionTemplate[]>{const rows=await libraryRows(tenantId,'forms');return [...missionTemplates(),...rows.filter(r=>r.kind!=='ARCHIVED').map(r=>r.values as unknown as MissionTemplate)]}
export async function tenantTemplate(tenantId:string,id:string){return (await availableTemplates(tenantId)).find(t=>t.id===id)??null}
export function jsonValue(value:unknown){return value as Prisma.InputJsonValue}
