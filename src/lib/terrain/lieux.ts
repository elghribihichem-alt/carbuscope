/**
 * Lieux du vivier terrain par CODE du référentiel territorial (lots R4a et R4b) : intervenants et bureaux d'étude.
 * Les anciennes colonnes de noms (gouvernorat, delegation, zones) reçoivent le nom par défaut du code jusqu'au lot R5 ;
 * l'écran affiche toujours le nom choisi par l'enseigne, à partir du code.
 */
import { codesLieu } from '@/lib/territoire/rattacher'
import { CODES_GOUVERNORATS, NOM_GOUVERNORAT_DEFAUT } from '@/lib/territoire/gouvernorats'
import { referentielTerritorial } from '@/lib/territoire/referentiel'

/** Zones (codes de gouvernorats) vérifiées, dans l'ordre, sans doublon ; le gouvernorat de résidence en tête. */
function zonesValides(zones: readonly string[], residence: string): string[] {
  return [...new Set([residence, ...zones.filter(z => CODES_GOUVERNORATS.includes(z))])].slice(0, 24)
}

/** Codes d'un intervenant (vérifiés : délégation dans le gouvernorat) et noms par défaut pour les anciennes colonnes. */
export async function lieuxIntervenant(d: { governorateCode: string; delegationCode?: string | null; zonesCodes: readonly string[] }, tenantId: string) {
  const { governorateCode, delegationCode } = await codesLieu({ governorateCode: d.governorateCode, delegationCode: d.delegationCode ?? null }, { tenantId, delegation: 'facultative' })
  const ref = await referentielTerritorial()
  const zonesCodes = zonesValides(d.zonesCodes, governorateCode)
  return {
    governorateCode, delegationCode, zonesCodes,
    gouvernorat: NOM_GOUVERNORAT_DEFAUT.get(governorateCode)!,
    delegation: delegationCode ? ref.parCode.get(delegationCode)?.nomDefaut ?? null : null,
    zones: zonesCodes.map(c => NOM_GOUVERNORAT_DEFAUT.get(c)!),
  }
}

/** Zones d'un bureau d'étude : codes vérifiés et noms par défaut. */
export function lieuxBureau(zonesCodes: readonly string[]) {
  const codes = [...new Set(zonesCodes.filter(z => CODES_GOUVERNORATS.includes(z)))]
  return { zonesCodes: codes, zones: codes.map(c => NOM_GOUVERNORAT_DEFAUT.get(c)!) }
}
