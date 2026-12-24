/**
 * GET : la liste des lieux (24 gouvernorats, 279 délégations) avec le NOM AFFICHÉ pour l'enseigne connectée
 * (son choix, sinon le nom par défaut). Ouverte à tout utilisateur qui a accès à un module (matrix-routes) :
 * c'est elle qui alimente les listes de choix et l'affichage des noms dans tous les écrans (lot R4a).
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
  const lieux = ref.lieux.map(l => ({ code: l.code, niveau: l.niveau, parentCode: l.parentCode, nom: ens.noms.get(l.code) ?? l.nomDefaut }))
  return NextResponse.json({ lieux }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
})
