import { Prisma } from "@prisma/client"
import { z } from "zod"

export const publicationKind = "SHADOW_NATIONAL_PUBLICATION"
export const publicationStates = ["SUBMITTED", "PUBLISHED", "DECLINED", "WITHDRAWN"] as const
const summary = z.object({ state: z.enum(publicationStates), reason: z.string() })

export function visibleNationalSite(siteId: Prisma.Sql) {
  return Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "TenantCatalogValue" p WHERE p."entityType"=${publicationKind}
      AND p.values->>'state'='WITHDRAWN' AND p.values->>'nationalId'=${siteId}
  )`
}

export async function shadowPublicationStates(tx: Prisma.TransactionClient, tenantId: string) {
  const items = await tx.tenantCatalogValue.findMany({
    where: { tenantId, entityType: publicationKind }, select: { entityId: true, values: true },
  })
  return Object.fromEntries(items.flatMap(row => {
    const parsed = summary.safeParse(row.values)
    return parsed.success ? [[row.entityId, parsed.data] as const] : []
  }))
}
