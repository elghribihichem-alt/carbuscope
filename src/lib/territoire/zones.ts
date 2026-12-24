/**
 * Zones du découpage administratif (contours, rattachement d'une position, points du Shadow Market) : chaque code reprend le
 * nom affiché par l'enseigne. Un code absent du référentiel (district de l'enseigne) garde son nom.
 */
export const nommerZones = <T extends { code: string; name: string }>(zones: readonly T[], noms: ReadonlyMap<string, string>): T[] =>
  zones.map(zone => ({ ...zone, name: noms.get(zone.code) ?? zone.name }))
