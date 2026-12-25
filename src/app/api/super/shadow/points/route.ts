import { routesConsole } from '@/lib/tenant/registre-terrain-route'
import { withPlatformSession } from '@/lib/tenant/route-errors'

/** Console, socle commun. Shadow Market : points de vente informels, et réponses aux propositions des enseignes. */
const socle = routesConsole('INFORMEL')
export const dynamic = 'force-dynamic'
export const GET = withPlatformSession(socle.lire)
export const POST = withPlatformSession(socle.ajouter)
export const PATCH = withPlatformSession(socle.modifier)
export const PUT = withPlatformSession(socle.trancher)
export const DELETE = withPlatformSession(socle.supprimer)
