import type {Prisma} from '@prisma/client'

export function auditFilter(params:URLSearchParams,tenantId:string):Prisma.TenantDataAuditWhereInput{
 const where:Prisma.TenantDataAuditWhereInput={tenantId}
 for(const key of ['actorId','entityType','action'] as const){const value=params.get(key);if(value){if(value.length>100)throw Error('Filtre trop long.');where[key]=value}}
 const q=params.get('q')?.trim();if(q){if(q.length>120)throw Error('Recherche trop longue.');where.OR=['actorName','entityId','entityType','action'].map(key=>({[key]:{contains:q}}))}
 const from=params.get('from'),to=params.get('to')
 if(from||to){const range:Prisma.DateTimeFilter={};for(const [value,key] of [[from,'gte'],[to,'lte']] as const){if(!value)continue;if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Date invalide.');const date=new Date(value+(key==='gte'?'T00:00:00.000Z':'T23:59:59.999Z'));if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)throw Error('Date invalide.');range[key]=date}if(from&&to&&from>to)throw Error('Période inversée.');where.createdAt=range}
 return where
}
