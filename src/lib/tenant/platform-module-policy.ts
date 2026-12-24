import { MATRIX_MODULES, type MatrixModule } from "./matrix-policy"

export const PLATFORM_MODULE_POLICY = "PLATFORM_MODULE_POLICY"
const moduleIds = new Set<string>(MATRIX_MODULES.map(([id]) => id))

export function readDisabledModules(value: unknown): MatrixModule[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is MatrixModule => typeof id === "string" && id !== "matrix" && moduleIds.has(id)))]
}

export function platformModuleKey(tenantId: string) {
  return { tenantId, entityType: PLATFORM_MODULE_POLICY, entityId: tenantId }
}
