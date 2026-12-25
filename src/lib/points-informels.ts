/** Shadow Market : l'influence des points de vente informels sur les stations. Les points eux-mêmes sont dans le registre de terrain. */
import { compteDansLesCalculs, etatDe, type Etat, type PointTerrain } from './registre-terrain'
import { kmEntre, mesurables, nombre, type StationCarte } from './stations-carte'

export const RAYONS_KM = [1, 3, 5] as const

export type Exposition = { station: StationCarte; nombres: Record<(typeof RAYONS_KM)[number], number>; proche: { point: PointTerrain; km: number } }
export type Impact = {
  /** Points vus sur place, seuls comptés. */
  vus: number; aVerifier: number; disparus: number
  /** Toutes les stations mesurables ayant un point à moins de 5 km, la plus exposée d'abord. */
  expositions: Exposition[]
  enseignes: { nom: string; own: boolean; couleur: string; exposees: number; total: number }[]
  gouvernorats: { code: string; vus: number; aVerifier: number; exposees: number; total: number }[]
}
/** Un nombre de points autour des stations. Aucune vente perdue n'est estimée : rien ne permet de la calculer aujourd'hui. */
export function mesurerImpact(points: PointTerrain[], stations: StationCarte[], rayonKm: number): Impact {
  const vus = points.filter(compteDansLesCalculs), base = mesurables(stations), max = RAYONS_KM[RAYONS_KM.length - 1]
  const expositions = base.flatMap((station): Exposition[] => {
    const proches = vus.map(point => ({ point, km: kmEntre(station.point!, point.point) })).filter(v => v.km <= max).sort((a, b) => a.km - b.km)
    return proches.length ? [{ station, proche: proches[0], nombres: Object.fromEntries(RAYONS_KM.map(r => [r, proches.filter(v => v.km <= r).length])) as Exposition['nombres'] }] : []
  })
  const auRayon = (e: Exposition) => e.nombres[rayonKm as (typeof RAYONS_KM)[number]] ?? 0
  expositions.sort((a, b) => auRayon(b) - auRayon(a) || a.proche.km - b.proche.km || a.station.code.localeCompare(b.station.code))
  const exposees = new Set(expositions.filter(auRayon).map(e => e.station.id)), enseignes = new Map<string, Impact['enseignes'][number]>()
  for (const s of base) {
    const e = enseignes.get(s.brandName) ?? { nom: s.brandName, own: s.own, couleur: s.brandColor, exposees: 0, total: 0 }
    e.total++; if (exposees.has(s.id)) e.exposees++
    enseignes.set(s.brandName, e)
  }
  const etats = points.map(p => ({ gouvernorat: p.gouvernorat, etat: etatDe(p) })), miennes = base.filter(s => s.own), compter = (etat: Etat) => etats.filter(e => e.etat === etat).length
  return {
    vus: vus.length, aVerifier: compter('REPERE'), disparus: compter('DISPARU'), expositions,
    enseignes: [...enseignes.values()].sort((a, b) => Number(b.own) - Number(a.own) || b.exposees / b.total - a.exposees / a.total || a.nom.localeCompare(b.nom, 'fr')),
    gouvernorats: [...new Set(etats.map(e => e.gouvernorat))].map(code => ({ code, vus: etats.filter(e => e.gouvernorat === code && e.etat === 'VU').length, aVerifier: etats.filter(e => e.gouvernorat === code && e.etat === 'REPERE').length,
      total: miennes.filter(s => s.gouvernorat === code).length, exposees: miennes.filter(s => s.gouvernorat === code && exposees.has(s.id)).length })).sort((a, b) => b.vus - a.vus || b.aVerifier - a.aVerifier || a.code.localeCompare(b.code)),
  }
}

/** 1 station sur 205 n'est pas « 0 % ». */
export const part = (a: number, b: number) => !b ? '-' : a && a * 100 / b < 1 ? 'moins de 1 %' : `${nombre(a * 100 / b)} %`
