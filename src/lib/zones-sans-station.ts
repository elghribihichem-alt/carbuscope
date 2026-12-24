/**
 * Zones sans station (24/12/2026) : délégations où aucune station n'est recensée, toutes enseignes confondues, avec leur population et
 * la station la plus proche. Les délégations où seuls les concurrents sont présents relèvent de Concurrence › Trous du réseau.
 * « Sans station recensée » n'est pas « sans station » : le recensement continue, et l'écran le dit.
 */
import type { MultiPolygon, Polygon } from 'geojson'
import { enCsv } from './csv'
import { distance, kmEntre, mesurables, type Point, type StationCarte } from './stations-carte'

export type DelegationSource = { code: string; gouvernorat: string; population: number | null; contour: MultiPolygon | Polygon }
/** Station du référentiel, réduite à sa délégation. `fiable` : faux pour une station livrée au mauvais endroit (Staroil à relever). */
export type Presence = { delegation: string | null; fiable: boolean; ouverte: boolean; fermee: boolean; enseigne: string; nom: string }
export type Zone = DelegationSource & { centre: Point; annoncees: string[]; fermees: string[]; proche: Voisine | null; mienne: Voisine | null }
export type Voisine = { station: StationCarte; km: number }
export type EspaceZones = {
  enseigne: string; gouvernorats: string[]; zones: Zone[]; delegations: number; stations: StationCarte[]
  /** Pourquoi rien n'est lisible : sans tout le marché sous les yeux, une zone paraîtrait vide à tort. */
  empechement: 'STATIONS' | 'RESEAU_SEUL' | null
  /** Stations dont la délégation n'est pas établie : l'une d'elles peut se trouver dans une zone. */
  aSituer: number
  /** Territoire limité : la station la plus proche peut se trouver hors du périmètre. */
  limite: boolean
  exporter: boolean; concurrence: boolean
}

/** Centre de gravité du plus grand morceau de la délégation. */
export function centreDe(contour: MultiPolygon | Polygon): Point {
  let grand = 0, centre: Point = [0, 0]
  for (const [anneau] of contour.type === 'Polygon' ? [contour.coordinates] : contour.coordinates) {
    let aire = 0, x = 0, y = 0
    for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
      const [ax, ay] = anneau[j], [bx, by] = anneau[i], f = ax * by - bx * ay
      aire += f; x += (ax + bx) * f; y += (ay + by) * f
    }
    if (Math.abs(aire) > grand) { grand = Math.abs(aire); centre = [x / (3 * aire), y / (3 * aire)] }
  }
  return centre
}

/** `presences` : toutes les stations visibles, pour dire si une délégation est vide ; `stations` : celles qui se mesurent, pour les distances. */
export function zonesSansStation(delegations: DelegationSource[], presences: Presence[], stations: StationCarte[]): Zone[] {
  const occupees = new Set(presences.filter(p => p.fiable && p.ouverte && p.delegation).map(p => p.delegation)), situees = mesurables(stations)
  return delegations.filter(d => !occupees.has(d.code)).map(d => {
    const centre = centreDe(d.contour), rangees = situees.map(station => ({ station, km: kmEntre(centre, station.point!) })).sort((a, b) => a.km - b.km)
    return { ...d, centre, annoncees: presences.filter(p => !p.fiable && p.ouverte && p.delegation === d.code).map(p => p.enseigne), fermees: presences.filter(p => p.fiable && p.fermee && p.delegation === d.code).map(p => `${p.enseigne} ${p.nom}`), proche: rangees[0] ?? null, mienne: rangees.find(v => v.station.own) ?? null }
  }).sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
}
export const population = (zones: Zone[]) => zones.reduce((t, z) => t + (z.population ?? 0), 0)

/** Éloignement de la station la plus proche, depuis le centre de la délégation. */
export const ELOIGNEMENTS_KM = [10, 20, 40] as const
export type FiltresZones = { gouvernorat: string; eloignement: number; annonce: '' | 'AUCUNE' | 'ANNONCEE' }
export const filtrerZones = (zones: Zone[], f: FiltresZones) => zones.filter(z => (!f.gouvernorat || z.gouvernorat === f.gouvernorat)
  && (!f.eloignement || (z.proche?.km ?? Infinity) >= f.eloignement) && (!f.annonce || (f.annonce === 'ANNONCEE') === z.annoncees.length > 0))

export function zonesCsv(zones: Zone[], enseigne: string, nomLieu: (code: string) => string): string {
  const dire = (v: Voisine | null) => v ? [v.station.name, v.station.brandName, distance(v.km)] : ['', '', '']
  return enCsv([
    ['Délégation', 'Gouvernorat', 'Population 2024', 'Station la plus proche', 'Enseigne', 'Distance depuis le centre', `Station ${enseigne} la plus proche`, 'Enseigne', 'Distance depuis le centre', 'Station annoncée, à relever', 'Station fermée'],
    ...zones.map(z => [nomLieu(z.code), nomLieu(z.gouvernorat), z.population ?? '', ...dire(z.proche), ...dire(z.mienne), z.annoncees.join(', '), z.fermees.join(', ')]),
  ])
}
