import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { emptyTenantProfile, tenantProfile } from '@/lib/tenant-profile'
import { catalogValues, CatalogConflictError, writeCatalogValues } from '@/lib/tenant/catalog'
import { allows } from '@/lib/tenant/matrix-policy'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { TenantScopeError } from '@/lib/tenant/prisma-scope'

export const dynamic = 'force-dynamic'
const entityType = 'TENANT_PROFILE'
const id = 'default'
const input = z.object({ profile: tenantProfile, version: z.number().int().min(0) }).strict()

async function readProfile() {
  const actor = await getSessionUser()
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez votre espace enseigne.')
  const row = (await catalogValues(actor, entityType)).find(record => record.entityId === id)
  return { actor, profile: row ? tenantProfile.parse(row.values) : emptyTenantProfile, version: row?.version ?? 0, canEdit: allows(actor.matrix, 'settings', 'manage') }
}

export const GET = withMatrix(async (_request: Request) => {
  const { profile, version, canEdit } = await readProfile()
  return NextResponse.json({ profile, version, canEdit })
})

export const PATCH = withMatrix(async (request: Request) => {
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Profil invalide.' }, { status: 400 })
  const { actor, profile: previous, version, canEdit } = await readProfile()
  if (!canEdit) throw new TenantScopeError('La gestion des paramètres de votre enseigne est requise.')
  const { profile: next, version: expectedVersion } = parsed.data
  if (version !== expectedVersion) return conflict()
  if (Object.keys(next).every(key => next[key as keyof typeof next] === previous[key as keyof typeof previous])) {
    return NextResponse.json({ profile: previous, version, canEdit })
  }
  try {
    const row = await writeCatalogValues(actor, entityType, id, next, previous, 'OVERRIDE', expectedVersion)
    return NextResponse.json({ profile: next, version: row.version, canEdit })
  } catch (error) {
    if (error instanceof CatalogConflictError) return conflict()
    throw error
  }
})

function conflict() {
  return NextResponse.json({ error: 'Le profil a été modifié depuis son ouverture. Rechargez-le avant d’enregistrer.' }, { status: 409 })
}
