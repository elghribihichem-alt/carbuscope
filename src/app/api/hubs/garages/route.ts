import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { routesEnseigne } from '@/lib/tenant/registre-terrain-route'
import { withTenantErrors } from '@/lib/tenant/route-errors'

/** Mobility Hubs : garages, ateliers et hubs vus par une enseigne : le socle commun et les siens. */
const points = routesEnseigne('GARAGE')
export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(points.lire))
export const POST = withMatrix(withTenantErrors(points.ajouter))
export const PATCH = withMatrix(withTenantErrors(points.modifier))
export const DELETE = withMatrix(withTenantErrors(points.supprimer))
