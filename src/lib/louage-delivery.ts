import delivery from '@/data/louages/stations-wave-2026-11-20.json'
import spatial from '@/data/louages/stations-wave-2026-11-20-spatial.json'
import { cleGouvernorat } from './territoire/gouvernorats'
import { texteRecherche } from './radar-territories'

// Explicit spelling aliases only; never relocate a station or infer a finer delegation.
const delegationKey = (name: string) => {
  const key = texteRecherche(name.replace(/^station\s+(?:de\s+)?louage\s+/i, '').replace(/\s+/g, ' '))
  return ({ 'al munastir': 'monastir', 'el ouslatia': 'ouesslatia', 'jerba midoun': 'djerba midoun', 'le kef est': 'kef est', 'la manouba': 'manouba', 'kef': 'le kef' } as Record<string, string>)[key] ?? key
}
export const LOUAGE_WAVE = delivery
export const LOUAGE_WAVE_REFERENCE = spatial.reference
export const LOUAGE_WAVE_REVIEW = delivery.stations.map(station => {
  const candidates = spatial.stations.find(item => item.id === station.id)?.candidates ?? []
  const governorates = candidates.filter(item => item.level === 'governorate' && item.inside)
  const delegations = candidates.filter(item => item.level === 'delegation' && item.inside)
  const issues: string[] = []
  if (governorates.length !== 1 || delegations.length !== 1) issues.push('Rattachement administratif ambigu ou indisponible.')
  if (governorates.length === 1 && cleGouvernorat(governorates[0].name) !== cleGouvernorat(station.governorate)) issues.push('Gouvernorat déclaré différent du contour contenant le point.')
  if (delegations.length === 1 && delegationKey(delegations[0].name) !== delegationKey(station.delegation)) issues.push('Délégation déclarée différente du contour contenant le point.')
  if (candidates.some(item => item.boundaryDistanceMeters <= 50)) issues.push('Point à moins de 50 m d’une limite : contrôle humain nécessaire.')
  return { station, candidates, issues, mapEligible: issues.length === 0, governorate: governorates[0]?.name ?? null, delegation: delegations[0]?.name ?? null }
})
