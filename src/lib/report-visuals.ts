import type { AdministrativeMetadata } from './administrative-contract'
import { AUTRES_ENSEIGNES, MARQUE } from './enseigne-couleurs'

/** Mêmes teintes à l'écran et dans le PDF (jetons de black-baril-jetons.css). */
export const REPORT_COULEURS = { reseau: MARQUE, autres: AUTRES_ENSEIGNES, fond: '#f4f2ed', territoire: '#ffffff', filet: '#c2bcae', texte: '#14181f', doux: '#545d68', piste: '#efece5' }
/** Repli des photographies enregistrées avant le 24/12/2026, dont les parts n'ont pas de couleur. */
const PALETTE = [MARQUE, AUTRES_ENSEIGNES, '#2a62c0', '#8a5a08', '#545d68', '#a8b0b9']
export const couleurPart = (part: ReportSlice, index: number) => part.couleur ?? PALETTE[index % PALETTE.length]
export const REPORT_LEGENDE = 'Bleu-vert : mon enseigne. Terre cuite : autres enseignes.'
export const REPORT_MAP_W = 160
export const REPORT_MAP_H = 76

export type ReportRing = [x: number, y: number][]
export type ReportMap = {
  title: string
  areas: { label: string; rings: ReportRing[]; labelAt?: [number,number] }[]
  points: { x: number; y: number; own: boolean }[]
  omitted: number
}
export type ReportBar = { label: string; own: number; rivals: number }
export type ReportSlice = { label: string; count: number; couleur?: string }
export type ReportVisuals = {
  version: 1
  boundary: AdministrativeMetadata | null
  maps: ReportMap[]
  bars: { title: string; rows: ReportBar[]; totalTerritories: number }
  donut: { title: string; rows: ReportSlice[]; total: number }
}

export function reportCharts(territoires: ReportBar[], repartition: { title: string; rows: ReportSlice[] }): Pick<ReportVisuals, 'bars' | 'donut'> {
  const presents = territoires.filter(row => row.own + row.rivals > 0).sort((a, b) => b.own + b.rivals - a.own - a.rivals || a.label.localeCompare(b.label, 'fr'))
  return {
    bars: { title: 'Stations recensées par gouvernorat', rows: presents.slice(0, 8), totalTerritories: presents.length },
    donut: { ...repartition, total: repartition.rows.reduce((total, row) => total + row.count, 0) },
  }
}

export function reportMapPath(rings: ReportRing[]): string {
  return rings.map(ring => ring.map(([x,y], index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ') + 'Z').join(' ')
}
