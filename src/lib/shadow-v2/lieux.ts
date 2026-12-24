/**
 * Noms affichés du Shadow Market (lot R4e). Un point garde en base les codes et les noms calculés à sa création, d'après les
 * limites administratives ; à la lecture, chaque code reprend le nom choisi par l'enseigne. Les relevés et les dossiers de
 * publication déjà figés ne sont jamais réécrits.
 */
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { nommerZones } from '../territoire/zones'

type Zone = { code: string; name: string }
type AvecTerritoire = { location: { governorates: Zone[]; delegations: Zone[] } }

/** Nom de l'enseigne par le code ; un code inconnu garde le nom enregistré. */
export function nommerTerritoire<T extends AvecTerritoire>(point: T, noms: ReadonlyMap<string, string>): T {
  return { ...point, location: { ...point.location, governorates: nommerZones(point.location.governorates, noms), delegations: nommerZones(point.location.delegations, noms) } }
}

/** `null` : noms par défaut de la plateforme (registre de publication de la console). */
export async function nommeurShadow(tenantId: string | null) {
  const { noms } = await nomsEnseigne(tenantId)
  return <T extends AvecTerritoire>(point: T) => nommerTerritoire(point, noms)
}
