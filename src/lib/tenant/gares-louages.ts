import { z } from 'zod'
import livraison from '@/data/gares-louages.json'
import type { EspaceGares, Gare } from '@/lib/gares-louages'
import { CODES_GOUVERNORATS } from '@/lib/territoire/gouvernorats'
import { dansTerritoire } from '@/lib/territoire/perimetre'
import type { SessionUser } from '@/lib/types'
import { requireMatrix } from './matrix'
import { allows, codesPerimetre, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { stationsPourCarte } from './stations-carte'

const fiche = z.object({
  id: z.string(), nom: z.string().min(2), lat: z.number().min(30).max(37.8), lng: z.number().min(7.3).max(12.1), gouvernorat: z.string().regex(/^TN-\d{2}$/), delegation: z.string().regex(/^DIS-\d{2}-TN-\d{2}-DE-\d+$/),
  milieu: z.enum(['URBAIN', 'RURAL']), position: z.enum(['RECUE', 'A_CONFIRMER', 'DOUTEUSE']), recueLe: z.iso.date(), note: z.string().default(''),
}).strict()
/** Référentiel commun des gares, livré avec l'application (relevés de novembre 2026). */
export const GARES: Gare[] = z.array(fiche).parse(livraison).map(({ lat, lng, ...g }) => ({ ...g, point: [lng, lat] }))

export async function espaceGares(actor: SessionUser | null): Promise<EspaceGares> {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour utiliser Gares de louages.')
  await requireMatrix(actor, 'traffic')
  const territoire = actor.matrix ? territoirePerimetre(actor.matrix.stationScope) : null
  return {
    enseigne: actor.brandName ?? 'Enseigne', gouvernorats: territoire ? codesPerimetre(actor.matrix!.stationScope) : [...CODES_GOUVERNORATS],
    gares: territoire ? GARES.filter(g => dansTerritoire(territoire, g.gouvernorat, g.delegation)) : GARES,
    stations: await stationsPourCarte({ ...actor, tenantId: actor.tenantId }), stationsDisponibles: allows(actor.matrix, 'stations'), exporter: allows(actor.matrix, 'traffic', 'export'),
  }
}
