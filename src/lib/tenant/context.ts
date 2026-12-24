import { AsyncLocalStorage } from 'node:async_hooks'
import { getSessionUser } from '@/lib/auth'
import type { SessionUser } from '@/lib/types'
import type { TenantScope } from './prisma-scope'

const serverScope = new AsyncLocalStorage<NonNullable<TenantScope>>()

/** The report worker resolves the active user and their Matrice before entering this scope. */
export function runInTenantScope<T>(user:SessionUser,run:()=>Promise<T>):Promise<T>{
  return serverScope.run({tenantId:user.tenantId,userId:user.id,role:user.role,brandSlug:user.brandSlug,matrix:user.matrix},run)
}

/** Tenant identity is resolved by the server. */
export async function resolveTenantScope(): Promise<TenantScope> {
  const explicit=serverScope.getStore()
  if(explicit)return explicit
  const user = await getSessionUser()
  return user ? {tenantId: user.tenantId, userId: user.id, role: user.role, brandSlug: user.brandSlug, matrix:user.matrix} : null
}
