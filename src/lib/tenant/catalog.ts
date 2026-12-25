import {invalidateRequestCatalog} from './request-cache'
﻿import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import type { SessionUser } from '@/lib/types'

export type CatalogType = 'STATION' | 'TRAFFIC_COUNT' | 'LAND_REQUEST' | 'HUB_REQUEST' | 'MARKET_MOVE' | 'AD_PANEL' | 'AD_SIGHTING' | 'AD_CAMPAIGN' | 'AD_PRICES' | 'TENANT_PROFILE'
export class CatalogConflictError extends Error{constructor(){super('La fiche a changé depuis son ouverture. Rechargez-la avant d’enregistrer.');this.name='CatalogConflictError'}}
export type Values = Record<string, Prisma.InputJsonValue | null>
export const objectValues = (value: unknown): Values => value && typeof value === 'object' && !Array.isArray(value) ? value as Values : {}

/** Field overlays, never a deep copy of the shared catalogue. Unset fields inherit future updates. */
export function mergeCatalogValues<T extends object>(base: T, values: unknown, allowed: readonly string[]): T {
  const patch = objectValues(values)
  const safe = Object.fromEntries(allowed.filter(key => Object.hasOwn(patch, key)).map(key => [key, patch[key]]))
  return { ...base, ...safe }
}

export async function catalogValues(user: SessionUser | null, entityType: CatalogType) {
  if (!user?.tenantId || user.role === 'SUPER_ADMIN') return []
  return db.tenantCatalogValue.findMany({ where: { tenantId: user.tenantId, entityType } })
}

export async function writeCatalogValues(user: SessionUser, entityType: CatalogType, entityId: string,
  patch: Values, before: Values, kind: 'OVERRIDE' | 'PRIVATE' = 'OVERRIDE', expectedVersion?:number, omitAuditFields: readonly string[] = []) {
  if (!user.tenantId || user.role === 'SUPER_ADMIN') throw new Error('Un tenant explicite est requis pour une personnalisation privée.')
  const tenantId = user.tenantId
  await invalidateRequestCatalog()
  return db.$transaction(async tx => {
    const key = { tenantId, entityType, entityId }
    const current = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    if(expectedVersion!==undefined && (current?.version??0)!==expectedVersion)throw new CatalogConflictError()
    const values = { ...objectValues(current?.values), ...patch }
    const record = expectedVersion!==undefined ? current ? await (async()=>{
      const changed=await tx.tenantCatalogValue.updateMany({where:{...key,version:expectedVersion},data:{values:values as Prisma.InputJsonObject,version:{increment:1}}})
      if(changed.count!==1)throw new CatalogConflictError()
      return tx.tenantCatalogValue.findUniqueOrThrow({where:{tenantId_entityType_entityId:key}})
    })() : await tx.tenantCatalogValue.create({data:{...key,kind,values:values as Prisma.InputJsonObject}}) : await tx.tenantCatalogValue.upsert({
      where: { tenantId_entityType_entityId: key },
      create: { ...key, kind, values: values as Prisma.InputJsonObject },
      update: { values: values as Prisma.InputJsonObject, version: { increment: 1 } },
    })
    await tx.tenantDataAudit.create({ data: {
      tenantId, actorId: user.id, actorName: user.name, entityType, entityId,
      action: kind === 'PRIVATE' && !current ? 'CREATE' : 'CUSTOMIZE',
      before: Object.fromEntries(Object.entries(before).filter(([key]) => !omitAuditFields.includes(key))) as Prisma.InputJsonObject,
      after: Object.fromEntries(Object.entries(patch).filter(([key]) => !omitAuditFields.includes(key))) as Prisma.InputJsonObject,
    } })
    return record
  }).catch(error=>{if(expectedVersion!==undefined&&error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw new CatalogConflictError();throw error})
}

/** Fiche privée effacée pour de bon, avec ce qui en dépend ; l'historique garde la trace. */
export async function supprimerCatalogValue(user: SessionUser & { tenantId: string }, entityType: CatalogType, entityId: string, version: number, before: Values = {}, dependances: CatalogType[] = []) {
  await invalidateRequestCatalog()
  const tenantId = user.tenantId
  await db.$transaction(async tx => {
    const retire = await tx.tenantCatalogValue.deleteMany({ where: { tenantId, entityType, entityId, version, kind: 'PRIVATE' } })
    if (!retire.count) throw new CatalogConflictError()
    if (dependances.length) await tx.tenantCatalogValue.deleteMany({ where: { tenantId, entityType: { in: dependances }, entityId } })
    await tx.tenantDataAudit.create({ data: { tenantId, actorId: user.id, actorName: user.name, entityType, entityId, action: 'DELETE', before: before as Prisma.InputJsonObject, after: {} } })
  })
}

export async function resetCatalogValues(user: SessionUser, entityType: CatalogType, entityId: string, fields?: string[]) {
  if (!user.tenantId || user.role === 'SUPER_ADMIN') throw new Error('Un tenant explicite est requis.')
  const tenantId = user.tenantId
  await invalidateRequestCatalog()
  return db.$transaction(async tx => {
    const key = {tenantId, entityType, entityId}
    const current = await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:key}})
    if (!current || current.kind === 'PRIVATE') return false
    const values = {...objectValues(current.values)}
    for(const key of fields ?? Object.keys(values)) delete values[key]
    // Keep an empty override row: version and history survive a reset.
    await tx.tenantCatalogValue.update({where:{tenantId_entityType_entityId:key},data:{values:values as Prisma.InputJsonObject,version:{increment:1}}})
    await tx.tenantDataAudit.create({data:{tenantId,actorId:user.id,actorName:user.name,entityType,entityId,action:'RESET',before:current.values as Prisma.InputJsonValue,after:values as Prisma.InputJsonObject}})
    return true
  })
}
