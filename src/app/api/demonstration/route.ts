import { NextResponse } from 'next/server'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { platformDb } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * État des jeux de données de DÉMONSTRATION (seed) encore présents dans le référentiel.
 * Lecture seule, sans donnée de tenant. Sert le bandeau « Démonstration » des écrans et des rapports :
 * dès qu'une source réelle remplace un jeu, il sort de la liste et le bandeau disparaît de lui-même.
 */
async function GET_() {
  const compte = (n: Promise<number>) => n.catch(() => 0)
  const [parc, parcDelegations, cites, projets, mouvements, pouvoirAchat, foncier, axesComptes, axes] = await Promise.all([
    compte(platformDb.governoratStat.count({ where: { demonstration: true } })),
    compte(platformDb.demographicDelegation.count({ where: { demonstration: true } })),
    compte(platformDb.demographicCite.count({ where: { demonstration: true } })),
    compte(platformDb.infraProject.count({ where: { demonstration: true } })),
    compte(platformDb.movement.count({ where: { demonstration: true } })),
    compte(platformDb.purchasingPower.count({ where: { demonstration: true } })),
    compte(platformDb.landIndicator.count({ where: { demonstration: true } })),
    compte(platformDb.roadAxis.count({ where: { tmj: { not: null } } })),
    compte(platformDb.roadAxis.count()),
  ])
  return NextResponse.json({
    jeux: {
      parc: parc + parcDelegations, cites, projets, mouvements, pouvoirAchat, foncier,
    },
    traficDisponible: axesComptes > 0,
    axes,
  }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}
export const GET = withMatrix(GET_)
