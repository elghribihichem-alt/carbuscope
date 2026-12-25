import { routesConsole } from '@/lib/tenant/registre-terrain-route'
import { withPlatformSession } from '@/lib/tenant/route-errors'

/** Console, socle commun. Mobility Hubs : garages, ateliers et hubs, et réponses aux propositions des enseignes. */
const socle = routesConsole('GARAGE')
export const dynamic = 'force-dynamic'
export const GET = withPlatformSession(socle.lire)
export const POST = withPlatformSession(socle.ajouter)
export const PATCH = withPlatformSession(socle.modifier)
export const PUT = withPlatformSession(socle.trancher)
export const DELETE = withPlatformSession(socle.supprimer)
