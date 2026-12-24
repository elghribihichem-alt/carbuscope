import type { AdministrativeMetadata } from './administrative-contract'
import type { ReportDefinition, ReportSection } from './report-center'

export const REPORT_PALETTE = ['#176b56', '#a55330', '#744870', '#a7732c', '#536b66', '#929184']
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
export type ReportSlice = { label: string; count: number }
export type ReportVisuals = {
  version: 1
  boundary: AdministrativeMetadata | null
  maps: ReportMap[]
  bars: { title: string; rows: ReportBar[]; totalTerritories: number }
  donut: { title: string; rows: ReportSlice[]; total: number }
}

export function reportCharts(template: ReportDefinition['template'], sections: ReportSection[]): Pick<ReportVisuals, 'bars' | 'donut'> {
  const rows = (title: string) => sections.find(section => section.title === title)?.rows ?? []
  const territory = rows('Répartition territoriale').map(([label, own, rivals]) => ({ label: String(label), own: Number(own), rivals: Number(rivals) }))
    .filter(row => row.own + row.rivals > 0).sort((a, b) => b.own + b.rivals - a.own - a.rivals || a.label.localeCompare(b.label, 'fr'))
  const byBrand = template === 'COMPETITION'
  const slices = rows(byBrand ? 'Répartition par enseigne' : 'État du réseau')
    .map(([label, a, b]) => ({ label: String(label), count: Number(a) + (byBrand ? 0 : Number(b)) }))
    .filter(row => row.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'))
  const donutRows = slices.length > 6 ? [...slices.slice(0, 5), { label: 'Autres catégories', count: slices.slice(5).reduce((total, row) => total + row.count, 0) }] : slices
  return {
    bars: { title: 'Stations recensées par gouvernorat', rows: territory.slice(0, 8), totalTerritories: territory.length },
    donut: { title: byBrand ? 'Répartition des stations recensées par enseigne' : 'États des stations recensées', rows: donutRows, total: slices.reduce((total, row) => total + row.count, 0) },
  }
}

export function reportMapPath(rings: ReportRing[]): string {
  return rings.map(ring => ring.map(([x,y], index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ') + 'Z').join(' ')
}
