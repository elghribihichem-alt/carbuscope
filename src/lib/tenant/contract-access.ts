import type { PrismaClient } from '@prisma/client'

export const TENANT_ACCESS_EPOCH = 'PLATFORM_ACCESS_EPOCH'
export const blocksTenantAccess = (status: string | undefined) => status === 'SUSPENDU' || status === 'RESILIE'

export async function contractAllowsSession(client: PrismaClient, tenantId: string | null, slug: string | null, issuedAt?: number) {
  if (!slug) return true
  const [contract, epoch] = await Promise.all([
    client.saasContract.findUnique({ where: { brandSlug: slug }, select: { status: true } }),
    tenantId && issuedAt !== undefined ? client.tenantCatalogValue.findUnique({
      where: { tenantId_entityType_entityId: { tenantId, entityType: TENANT_ACCESS_EPOCH, entityId: 'current' } },
      select: { updatedAt: true },
    }) : null,
  ])
  return !blocksTenantAccess(contract?.status) && (!epoch || (issuedAt ?? 0) > epoch.updatedAt.getTime())
}
