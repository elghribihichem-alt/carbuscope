import type { StationDTO } from './types'
import { stationFieldKnown } from './station-source'
import { positionPrecise } from './proximite-stations'
import { nomDelegStation, nomGouvStation } from './territoire/station'

/** Ce qu'il reste à compléter sur une fiche station (compteurs cliquables de « Mes stations »). */
export const A_COMPLETER = {
  position: { libelle: 'Position à relever', aide: 'Position livrée par défaut, partagée ou hors cadre' },
  territoire: { libelle: 'Territoire à compléter', aide: 'Gouvernorat ou délégation manquant' },
  etat: { libelle: 'État à établir', aide: 'On ne sait pas si la station est en service' },
  adresse: { libelle: 'Adresse à compléter', aide: 'Adresse absente' },
  services: { libelle: 'Services à renseigner', aide: 'Aucun service noté sur la fiche' },
  axe: { libelle: 'Axe à rattacher', aide: 'Station sans route de rattachement' },
} as const
export type Manque = keyof typeof A_COMPLETER
export const MANQUES = Object.keys(A_COMPLETER) as Manque[]

export function manque(s: StationDTO, cle: Manque): boolean {
  switch (cle) {
    case 'position': return !positionPrecise(s)
    case 'territoire': return !nomGouvStation(s).trim() || !nomDelegStation(s).trim()
    case 'etat': return s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status')
    case 'adresse': return !s.address?.trim() || !stationFieldKnown(s, 'address')
    case 'services': return !s.services.length
    case 'axe': return !s.roadLinks?.length
  }
}
export function compterManques(stations: StationDTO[]): Record<Manque, number> {
  const total = Object.fromEntries(MANQUES.map(cle => [cle, 0])) as Record<Manque, number>
  for (const s of stations) for (const cle of MANQUES) if (manque(s, cle)) total[cle]++
  return total
}
