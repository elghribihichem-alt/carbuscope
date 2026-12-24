/** Demonstration operations, using supplied station coordinates where available.
 * Never part of the fuel station reference or observed traffic.
 */
import { LOUAGE_STATIONS, type LouageTerminus } from './louage-reference'
import { codeGouvernorat } from './territoire/gouvernorats'
export type { LouageTerminus } from './louage-reference'
export type LouageCategory = 'ROUGE' | 'BLEUE' | 'JAUNE'
export type LouageLine = {
  id: string; origin: LouageTerminus; destination: LouageTerminus; category: LouageCategory
  fleet: number; outward: number; inward: number; distanceKm: number
  attachment: string; note: string
}
export const LOUAGE_CATEGORIES: Record<LouageCategory, { label: string; color: string; description: string }> = {
  ROUGE: { label: 'Bande rouge', color: '#e24b58', description: 'Intergouvernorats' },
  BLEUE: { label: 'Bande bleue', color: '#2580bc', description: 'Interdélégations' },
  JAUNE: { label: 'Bande jaune', color: '#b88c0a', description: 'Rural ↔ urbain' },
}
const tunis = LOUAGE_STATIONS.find(station => station.id === 'GL-BAB-ALIOUA')!
const hammamet = { id: 'demo-hammamet', name: 'Hammamet', governorate: 'Nabeul', lat: 36.402, lng: 10.614 }
const kairouan = LOUAGE_STATIONS.find(station => station.id === 'GL-KAIROUAN')!
const haffouz = { id: 'demo-haffouz', name: 'Haffouz', governorate: 'Kairouan', lat: 35.632, lng: 9.676 }
export function demoLouageLines(): LouageLine[] {
  return [
    { id: 'DEMO-L01', origin: tunis, destination: hammamet, category: 'ROUGE', fleet: 86, outward: 3, inward: 2, distanceKm: 76,
      attachment: 'À documenter', note: 'Exemple d’origine fourni : 86 véhicules, 3 allers et 2 retours par véhicule. Valeurs du scénario modifiables ; distance hypothétique. Coordonnées corrigées de Bab Alioua fournies le 18/11/2026 ; Hammamet indicatif. Répartition entre gares non renseignée.' },
    { id: 'DEMO-L02', origin: kairouan, destination: haffouz, category: 'BLEUE', fleet: 24, outward: 2, inward: 2, distanceKm: 45,
      attachment: 'À documenter', note: 'Ligne et paramètres de démonstration. Coordonnées de Kairouan fournies ; Haffouz reste indicatif. Exploitation à remplacer par un relevé documenté.' },
    { id: 'DEMO-L03', origin: { id: 'demo-rural', name: 'Zone rurale · Haffouz', governorate: 'Kairouan', lat: 35.705, lng: 9.584 }, destination: haffouz,
      category: 'JAUNE', fleet: 12, outward: 2, inward: 2, distanceKm: 18, attachment: 'À documenter',
      note: 'Exemple rural schématique. Aucun point de transport réel validé.' },
  ]
}
export function lineMetrics(line: LouageLine, multiplier: number, consumption: number, price: number) {
  const values = [line.fleet, line.outward, line.inward, line.distanceKm, multiplier, consumption, price]
  if (values.some(value => !Number.isFinite(value) || value < 0) || multiplier < 1
    || [line.fleet, line.outward, line.inward, multiplier].some(value => !Number.isSafeInteger(value))) throw Error('Hypothèses invalides.')
  const outward = line.fleet * line.outward * multiplier
  const inward = line.fleet * line.inward * multiplier
  const trips = outward + inward
  const km = trips * line.distanceKm
  const litres = km * consumption / 100
  return { outward, inward, trips, km, litres, cost: litres * price, imbalance: outward - inward }
}
/** Illustrative hourly shares sum to one: the daily total is preserved. */
export const LOUAGE_HOURLY_WEIGHTS = Array.from({ length: 24 }, (_, hour) =>
  hour >= 7 && hour < 10 || hour >= 17 && hour < 20 ? 1.5 : hour >= 22 || hour < 6 ? .2 : .85)
export function hourlyShare(hour: number) {
  return (LOUAGE_HOURLY_WEIGHTS[hour] ?? 0) / LOUAGE_HOURLY_WEIGHTS.reduce((sum, value) => sum + value, 0)
}
export function lineName(line: LouageLine) { return `${line.origin.name} ↔ ${line.destination.name}` }

/** Districts de l'enseigne rangés par code de gouvernorat ; « Kef » et « Le Kef » mènent au même district. */
export function districtDuLieu(districts: Record<string, string>, gouvernorat: string): string | undefined {
  const code = codeGouvernorat(gouvernorat)
  return code ? districts[code] : undefined
}

export type LouageGrouping = 'category' | 'originGovernorate' | 'destinationGovernorate' | 'originDistrict' | 'destinationDistrict' | 'attachment'
export type LouageMeasure = 'fleet' | 'trips' | 'km' | 'litres' | 'cost'
export type LouageDirection = 'both' | 'outward' | 'inward'
export function aggregateLouages(lines: LouageLine[], options: { grouping: LouageGrouping; measure: LouageMeasure; direction: LouageDirection; multiplier: number; consumption: number; price: number; districts: Record<string, string>; nomGouv?: (gouvernorat: string) => string }) {
  const nomGouv = options.nomGouv ?? (nom => nom)
  const groups = new Map<string, { name: string; value: number; lineCount: number; ROUGE: number; BLEUE: number; JAUNE: number }>()
  for (const line of lines) {
    const metrics = lineMetrics(line, options.multiplier, options.consumption, options.price)
    const trips = options.direction === 'both' ? metrics.trips : metrics[options.direction]
    const km = trips * line.distanceKm
    const litres = km * options.consumption / 100
    const value = { fleet: line.fleet, trips, km, litres, cost: litres * options.price }[options.measure]
    const name = options.grouping === 'category' ? LOUAGE_CATEGORIES[line.category].label
      : options.grouping === 'attachment' ? line.attachment
        : options.grouping === 'originGovernorate' ? nomGouv(line.origin.governorate)
          : options.grouping === 'destinationGovernorate' ? nomGouv(line.destination.governorate)
            : districtDuLieu(options.districts, options.grouping === 'originDistrict' ? line.origin.governorate : line.destination.governorate) ?? 'Non renseigné'
    const group = groups.get(name) ?? { name, value: 0, lineCount: 0, ROUGE: 0, BLEUE: 0, JAUNE: 0 }
    group.value += value
    group.lineCount++
    group[line.category] += value
    groups.set(name, group)
  }
  return [...groups.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'fr'))
}
