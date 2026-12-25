import { routesDemandes } from '@/lib/tenant/demandes-terrain-route'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

/** Dossiers de hub. */
const dossiers = routesDemandes('hub')
export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(dossiers.lire))
export const POST = withMatrix(withTenantErrors(dossiers.creer))
export const PATCH = withMatrix(withTenantErrors(dossiers.modifier))
export const DELETE = withMatrix(withTenantErrors(dossiers.supprimer))
