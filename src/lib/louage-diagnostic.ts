import type { StationDTO } from './types'
import type { NetworkHit, NetworkSchedule } from './louage-network'
import { locatableStation } from './radar-territories'
import { stationFieldKnown } from './station-source'

export type StationDiagnostic = {
  stationId: string
  proximity: 'NEAR' | 'OUTSIDE' | 'UNLOCATED' | 'UNAVAILABLE'
  distanceMetres: number | null
  vehicles: number | null
  passages: number | null
  lines: { id: string; name: string; distanceKind: 'HYPOTHESIS' | 'PARTIAL'; distanceMetres: number; vehicles: number; passages: number }[]
  documented: string[]
  missing: string[]
  toCheck: string[]
  potentialScore: null
  captureScore: null
  scoreReason: string
}

/** A geographic diagnostic, never an inference of visits, sales or market share.
 * Vehicle IDs are scenario identities dedicated to their line, not tracked drivers.
 * A station can appear near several lines; trips and vehicles are unioned once. */
export function stationDiagnostics(stations: StationDTO[], schedule: NetworkSchedule, hits: NetworkHit[], available: boolean): StationDiagnostic[] {
  const lineIndex = new Map(schedule.lines.map(row => [row.line.id, row]))
  const tripsByLine = new Map<string, NetworkSchedule['trips']>()
  for (const trip of schedule.trips) {
    const values = tripsByLine.get(trip.lineId) ?? []
    values.push(trip); tripsByLine.set(trip.lineId, values)
  }
  const hitsByStation = new Map<string, Map<string, NetworkHit>>()
  for (const hit of hits) {
    if (!Number.isFinite(hit.distanceMetres) || hit.distanceMetres < 0 || !tripsByLine.has(hit.lineId)) continue
    const group = hitsByStation.get(hit.stationId) ?? new Map<string, NetworkHit>(), old = group.get(hit.lineId)
    if (!old || hit.distanceMetres < old.distanceMetres) group.set(hit.lineId, hit)
    hitsByStation.set(hit.stationId, group)
  }
  return stations.map(station => {
    const located = locatableStation(station), valid = available && !schedule.issues.length && located
    const associated = valid ? [...(hitsByStation.get(station.id)?.values() ?? [])] : []
    const vehicleIds = new Set<string>(), tripIds = new Set<string>()
    const lines: StationDiagnostic['lines'] = associated.flatMap(hit => {
      const row = lineIndex.get(hit.lineId), trips = tripsByLine.get(hit.lineId) ?? []
      if (!row || row.issues.length) return []
      const vehicles = new Set(trips.map(trip => trip.vehicleId))
      for (const trip of trips) { vehicleIds.add(trip.vehicleId); tripIds.add(trip.id) }
      return [{ id: hit.lineId, name: `${row.line.origin.name} ↔ ${row.line.destination.name}`, distanceKind: row.line.distanceKind, distanceMetres: hit.distanceMetres, vehicles: vehicles.size, passages: trips.length }]
    }).sort((a,b) => a.distanceMetres - b.distanceMetres)
    const documented: string[] = [], missing: string[] = [], toCheck = ['Accès réel depuis le trajet, sens de circulation et détour nécessaire.', 'Fréquentation des louages et ravitaillements pendant des créneaux définis.', 'Habitudes et motifs de choix des chauffeurs, avec méthode d’échantillonnage.']
    if (station.source?.provider) documented.push(`Source déclarée : ${station.source.provider}${station.source.deliveryDate ? ' · réception ' + station.source.deliveryDate : ''}.`)
    else missing.push('Source du référentiel non renseignée.')
    if (!station.source?.deliveryDate) missing.push('Date de réception du référentiel non renseignée.')
    if (stationFieldKnown(station, 'status') && station.status !== 'UNKNOWN') {
      documented.push(`État déclaré : ${{ ACTIVE:'active', CLOSED:'fermée', RENOVATION:'en travaux', PROJECT:'projet' }[station.status]}.`)
      if (station.status !== 'ACTIVE') toCheck.unshift('Confirmer l’état d’exploitation avant de programmer le recueil en station.')
    } else missing.push('État d’exploitation non renseigné.')
    if (station.services.length) documented.push(`${station.services.length} service(s) renseigné(s) dans le référentiel.`)
    if (!stationFieldKnown(station,'services')) missing.push('Inventaire des services incomplet : une absence dans la liste ne vaut pas absence sur place.')
    if (!stationFieldKnown(station,'traffic')) missing.push('Trafic routier non renseigné ; aucun zéro substitué.')
    if (!located) missing.push('Coordonnées hors de l’enveloppe cartographique : proximité indisponible.')
    if (!station.source?.fieldVerified) missing.push('Vérification terrain indépendante non documentée dans cette fiche.')
    if (lines.some(line => line.distanceKind === 'PARTIAL')) missing.push('Analyse limitée aux portions de trajet disponibles ; raccordements exclus.')
    if (lines.some(line => line.distanceKind === 'HYPOTHESIS')) missing.push('Proximité de gares comprenant des terminus indicatifs de démonstration.')
    return {
      stationId: station.id, proximity: !located ? 'UNLOCATED' : !valid ? 'UNAVAILABLE' : lines.length ? 'NEAR' : 'OUTSIDE',
      distanceMetres: lines.length ? Math.min(...lines.map(line => line.distanceMetres)) : null,
      vehicles: valid ? vehicleIds.size : null, passages: valid ? tripIds.size : null, lines, documented, missing, toCheck,
      potentialScore: null, captureScore: null,
      scoreReason: 'Méthode de potentiel à définir ; captation à mesurer sur des observations validées. Aucune note automatique.',
    }
  })
}

/** Guides accompanying the two published quantitative Missions templates.
 * Observed quantities and simulation assumptions remain separate. */
export const LOUAGE_SURVEY_GUIDES = [
  { id: 'station-recueil-v1', title: 'Recueil en station', questions: [
    'Définir la date, les créneaux, la durée et la méthode de comptage.',
    'Compter les entrées de louages et les ravitaillements ; distinguer visites et véhicules distincts.',
    'Relever les litres uniquement lorsqu’ils sont documentés ; préciser combien de ravitaillements disposent d’un volume.',
    'Recenser les services utilisés et les difficultés observées : attente, accès, indisponibilité.',
    'Indiquer la source de chaque mesure ; laisser inconnue toute donnée non recueillie.',
  ] },
  { id: 'driver-habits-v1', title: 'Habitudes des chauffeurs', questions: [
    'Ligne desservie et fréquence habituelle des trajets.',
    'Stations ou enseignes habituelles et fréquence d’approvisionnement.',
    'Motifs du choix : accès, proximité, attente, accueil, services, habitudes, accord commercial.',
    'Raisons éventuelles d’éviter une station et détour accepté.',
    'Améliorations susceptibles de faire évoluer les habitudes ; définir l’échantillon et éviter les réponses répétées.',
  ] },
] as const
export const DIAGNOSTIC_LIMITS = [
  'Scénario simulé sur une journée ; effectifs dédiés par ligne et volumes hypothétiques.',
  'Une proximité ne prouve ni accès, ni arrêt, ni achat. Aucune consommation affectée à une station.',
  'Pas de part de marché obtenue en divisant des visites observées par des flux simulés.',
  'Un même véhicule ou trajet peut approcher plusieurs stations : ne pas additionner les lignes du diagnostic pour obtenir une flotte unique.',
  'Hors du rayon calculé ne signifie pas faible potentiel ; géométrie et lignes manquantes restent possibles.',
]
