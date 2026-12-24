/**
 * GET : les 24 gouvernorats et 279 délégations, avec le nom par défaut, le nom choisi par l'enseigne connectée et les
 * écritures reconnues. Droit « Paramètres · Consulter » (matrix-routes).
 */
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { nomsEnseigne, referentielTerritorial } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(async () => {
  const actor = await getSessionUser()
  const tenantId = actor?.role === 'SUPER_ADMIN' ? null : actor?.tenantId ?? null
  const [ref, ens] = await Promise.all([referentielTerritorial(), nomsEnseigne(tenantId)])
  const lieux = ref.lieux.map(l => {
    const p = ens.personnalises.get(l.code)
    return { code: l.code, niveau: l.niveau, parentCode: l.parentCode, district: l.district, nomDefaut: l.nomDefaut, nomEnseigne: p?.nom ?? null, modifieLe: p?.updatedAt.toISOString() ?? null, variantes: l.variantes }
  })
  return NextResponse.json({ lieux, personnalises: ens.personnalises.size }, { headers: { 'Cache-Control': 'no-store' } })
})
