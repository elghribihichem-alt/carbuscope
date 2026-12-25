'use client'
/** Lot de points candidats (veille terrain) : lecture d'un classeur, modèle vierge, export des résultats. */
import { COTES } from './cote-route'
import type { FichePoint } from './fiche-point-types'

export const MAX_LOT = 100
export type Candidat = {
  id: number; nom: string; lat: number; lng: number; source: string; date: string; remarque: string; type: string; services: string; reseau: string
  alertes: string[]; hub?: FichePoint; station?: FichePoint
}
export type LectureLot = { candidats: Candidat[]; rejets: string[] }

const sansAccent = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const COLONNES: Record<string, string[]> = {
  nom: ['nom', 'name', 'libelle', 'designation', 'site', 'point', 'emplacement'],
  lat: ['latitude', 'lat', 'y'],
  lng: ['longitude', 'lng', 'lon', 'long', 'x'],
  gps: ['gps', 'coordonnees', 'coordonneesgps', 'position', 'coords'],
  source: ['source', 'releveur', 'releve', 'auteur'],
  date: ['date', 'datedureleve', 'datereleve', 'daterelevé'],
  type: ['type', 'typologie', 'typedepoint'],
  services: ['services', 'service', 'prestations'],
  reseau: ['reseau', 'marque', 'reseauoumarque'],
  remarque: ['remarque', 'remarques', 'note', 'notes', 'commentaire', 'observation'],
}
const nombre = (v: unknown) => typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.'))
function km(a: Candidat, b: Candidat) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r
  return 12742 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2))
}
function dateTexte(v: unknown) {
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10) }
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v ?? '').trim()
}

export async function lireLot(fichier: File): Promise<LectureLot> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await fichier.arrayBuffer(), { type: 'array', cellDates: true })
  const feuille = wb.Sheets[wb.SheetNames.find(n => /donn|point/i.test(n)) ?? wb.SheetNames[0]]
  const lignes = XLSX.utils.sheet_to_json<Record<string, unknown>>(feuille, { defval: '' })
  const rejets: string[] = [], candidats: Candidat[] = []
  if (!lignes.length) return { candidats, rejets: ['Le fichier ne contient aucune ligne.'] }
  const entetes = Object.keys(lignes[0])
  const col = (cle: string) => entetes.find(h => COLONNES[cle].includes(sansAccent(h)))
  const [cNom, cLat, cLng, cGps, cSrc, cDate, cRem, cType, cServices, cReseau] = ['nom', 'lat', 'lng', 'gps', 'source', 'date', 'remarque', 'type', 'services', 'reseau'].map(col)
  if (!(cLat && cLng) && !cGps) return { candidats, rejets: ['Colonnes introuvables : il faut « Latitude » et « Longitude », ou une colonne « GPS » au format « latitude, longitude ».'] }
  lignes.forEach((l, i) => {
    const n = i + 2
    let lat = NaN, lng = NaN
    if (cLat && cLng && String(l[cLat]).trim() !== '') { lat = nombre(l[cLat]); lng = nombre(l[cLng]) }
    else if (cGps) { const m = String(l[cGps]).replace(/\s/g, '').match(/^(-?\d+(?:\.\d+)?)[,;/](-?\d+(?:\.\d+)?)$/) ?? String(l[cGps]).match(/(-?\d+[.,]\d+)\s*[;,/ ]\s*(-?\d+[.,]\d+)/); if (m) { lat = nombre(m[1]); lng = nombre(m[2]) } }
    const nom = String(cNom ? l[cNom] : '').trim() || `Point ${n - 1}`
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { if (Object.values(l).some(v => String(v).trim())) rejets.push(`Ligne ${n} (${nom}) : coordonnées illisibles.`); return }
    let inverse = false
    if (lat >= 7 && lat <= 12 && lng >= 30 && lng <= 38) { [lat, lng] = [lng, lat]; inverse = true }   // colonnes inversées : on redresse et on le dit
    if (lat < 30 || lat > 38 || lng < 7 || lng > 12) { rejets.push(`Ligne ${n} (${nom}) : point hors de la Tunisie (${lat}, ${lng}).`); return }
    if (candidats.length >= MAX_LOT) { rejets.push(`Ligne ${n} (${nom}) : au-delà de ${MAX_LOT} points, ligne ignorée.`); return }
    candidats.push({ id: candidats.length + 1, nom, lat, lng, source: cSrc ? String(l[cSrc]).trim() : '', date: dateTexte(cDate ? l[cDate] : ''), remarque: cRem ? String(l[cRem]).trim() : '', type: cType ? String(l[cType]).trim() : '', services: cServices ? String(l[cServices]).trim() : '', reseau: cReseau ? String(l[cReseau]).trim() : '', alertes: inverse ? ['Latitude et longitude inversées dans le fichier, redressées'] : [] })
  })
  // Contrôles entre candidats : doublons et candidats qui se feraient concurrence entre eux.
  for (const a of candidats) for (const b of candidats) {
    if (a.id >= b.id) continue
    const d = km(a, b)
    if (d < 0.05) { a.alertes.push(`Doublon probable du n° ${b.id}`); b.alertes.push(`Doublon probable du n° ${a.id}`) }
    else if (d < 3) { a.alertes.push(`N° ${b.id} à ${d.toFixed(1).replace('.', ',')} km`); b.alertes.push(`N° ${a.id} à ${d.toFixed(1).replace('.', ',')} km`) }
  }
  if (!candidats.length && !rejets.length) rejets.push('Aucun point lisible dans le fichier.')
  return { candidats, rejets }
}

export async function telechargerModeleLot() {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const notice = [['BLACK BARIL · Lot de points candidats (veille terrain)'], [''],
    ['Une ligne par emplacement relevé. 100 points au plus par lot.'],
    ['Latitude et Longitude en degrés décimaux (ex. 36.713018 / 10.370261), point ou virgule acceptés.'],
    ['À défaut, une seule colonne GPS au format « latitude, longitude », telle que copiée depuis une carte.'],
    ['Source et Date du relevé : qui a relevé le point, et quand. Elles suivent le point dans les résultats.'],
    ['Les points hors de la Tunisie ou illisibles sont signalés, jamais corrigés en silence.']]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(notice), 'Notice')
  const donnees = XLSX.utils.aoa_to_sheet([['Nom', 'Latitude', 'Longitude', 'Source', 'Date du relevé', 'Remarque']])
  donnees['!cols'] = [{ wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 22 }, { wch: 15 }, { wch: 40 }]
  XLSX.utils.book_append_sheet(wb, donnees, 'Données')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Nom', 'Latitude', 'Longitude', 'Source', 'Date du relevé', 'Remarque'], ['Terrain Bir El Bey, bord RN1', 36.713018, 10.370261, 'Veille terrain', '2026-12-15', 'Terrain nu, accès des deux sens']]), 'Exemple')
  XLSX.writeFile(wb, 'modele-lot-points-candidats.xlsx')
}

export async function exporterLot(candidats: Candidat[], objectif: 'hub' | 'station') {
  const XLSX = await import('xlsx')
  const lignes = candidats.map(c => {
    const h = c[objectif]
    return {
      'N°': c.id, Nom: c.nom, Latitude: c.lat, Longitude: c.lng, Source: c.source, 'Date du relevé': c.date, Remarque: c.remarque,
      Gouvernorat: h?.territoire.gouvernorat ?? '', Délégation: h?.territoire.delegation ?? '', Milieu: h?.territoire.milieu ?? '',
      'Population 3 km (estimée)': h?.population[1].habitants ?? '', 'Axe le plus proche': h?.axes[0] ? `${h.axes[0].code} · ${h.axes[0].distanceM} m` : 'aucun à 600 m',
      'Enseigne à 3 km': h?.stations[1].enseigne ?? '', 'Concurrentes à 3 km': h?.stations[1].concurrentes ?? '',
      'Concurrente la plus proche': h?.plusProcheConcurrente ? `${h.plusProcheConcurrente.enseigne} ${h.plusProcheConcurrente.nom} · ${h.plusProcheConcurrente.distanceKm} km` : '',
      'Enseigne la plus proche': h?.plusProcheEnseigne ? `${h.plusProcheEnseigne.nom} · ${h.plusProcheEnseigne.distanceKm} km` : '',
      ...(objectif === 'hub' ? { 'Garages vus à 3 km': h?.garages?.cercles[1].vus ?? '', 'Garages à vérifier à 3 km': h?.garages?.cercles[1].aVerifier ?? '', 'Hub de l’enseigne le plus proche': h?.hubs?.plusProche ? `${h.hubs.plusProche.nom} · ${h.hubs.plusProche.distanceKm} km` : 'aucun' }
        : { 'Même route': h?.route ? `${h.route.axe}${h.route.cote ? ` · ${COTES[h.route.cote]}` : ''}` : '', 'Stations sur la même route (10 km)': h?.route?.stations.length ?? '' }),
      Alertes: [...c.alertes, ...(h?.avertissements ?? [])].join(' · '),
    }
  })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), 'Résultats')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Méthode'], ['Population : population 2024 des délégations répartie à la surface (estimation, en attendant la couche des cités).'], ['Stations : positions fiables seulement, en service ou état non établi.'], ...(objectif === 'hub' ? [['Garages : socle commun et garages de l’enseigne. Seuls ceux vus sur place sont comptés, et le recensement n’est pas complet.'], ['Aucune note : les mesures sont données telles quelles, l’enseigne juge.']] : [['Aucune note : les mesures sont données telles quelles, l’enseigne juge.'], ['Même route : axe numéroté à 300 m ou moins ; stations du même axe à 10 km au plus à vol d’oiseau.']]), [`Calculé le ${new Date().toLocaleString('fr-FR')}`]]), 'Méthode')
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0')
  XLSX.writeFile(wb, `lot-points-${objectif === 'hub' ? 'hubs' : 'stations'}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}h${p(d.getMinutes())}.xlsx`)
}
