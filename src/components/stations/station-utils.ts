// CarbuScope — utilitaires du module « Mes stations » (A.4)
// Exports CSV/Excel, helpers de formatage FR, référentiel des 24 gouvernorats.

import { nomGouvStation, nomDelegStation } from '@/lib/territoire/station'
import {stationFieldKnown} from '@/lib/station-source'
import { STATUS_LABELS } from "@/lib/types"
import type { StationDTO } from "@/lib/types"
import {ROAD_RELATIONS} from '@/lib/station-roads'
import {REPERES,SITUATIONS,situationConfirmee} from '@/lib/situation'
import {libelleClasse,origineClasse} from '@/lib/station-classification'

/** Libellés lisibles des champs d'historique de fiche station. */
export const FIELD_LABELS: Record<string, string> = {
  name: "Nom",
  address: "Adresse",
  status: "Statut",
  traffic: "Trafic captif",
  open24: "Horaires 24h/24",
  open7j: "Ouverture 7j/7",
  gouvernorat: "Gouvernorat",
  delegation: "Délégation",
  situation: "Situation",
  classe: "Classe",
  verifiedBy: "Vérifié par",
  lastVerified: "Vérifié le",
  roadLinks: "Axes routiers",
  photoUrl: "Photo",
  services: "Services",
  rating: "Note",
  lat: "Latitude",
  lng: "Longitude",
}

/** Date courte FR : « 5 janv. 2026 ». */
export function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
}

/** Horodatage fichier : « 2026-01-31 ». */
export function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

function csvCell(v: unknown): string {
  const s = exportCell(v)
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Spreadsheet formula prefixes are neutralized on text; numeric cells stay numeric in XLSX. */
export function exportCell(value:unknown):string {
  const text=value==null?'':String(value)
  return typeof value==='string'&&/^[\s]*[=+@-]/.test(text)?"'"+text:text
}

/** Construit le CSV (séparateur « ; », pour tableurs FR). */
export function stationExportRows(stations: StationDTO[]): (string|number)[][] {
  const header = [
    "Code", "Nom", "Gouvernorat", "Délégation", "Code gouvernorat", "Code délégation", "Adresse", "Latitude", "Longitude",
    "Statut", "Trafic captif", "24h/24", "7j/7", "Note", "Avis", "Services",
    "Dernière vérification", "Vérifié par", "Enseigne", "Classe", "Score / 100", "Origine de la classe",
    "Réseau routier", "Situation", "Situation confirmée", "Repères",
    "Fichier source", "Ligne source", "Date de livraison", "Date de source déclarée",
  ]
  const rows = stations.map((s) => [
    s.code, s.name, nomGouvStation(s), nomDelegStation(s), s.governorateCode ?? '', s.delegationCode ?? '', s.address,
    s.lat, s.lng, STATUS_LABELS[s.status] ?? s.status, stationFieldKnown(s,'traffic')?s.traffic:'Non renseigné',
    stationFieldKnown(s,'open24')?(s.open24?'Oui':'Non'):'Non renseigné', stationFieldKnown(s,'open7j')?(s.open7j?'Oui':'Non'):'Non renseigné',
    s.reviewsCount?s.rating:'Non renseignée', s.reviewsCount, s.services.map((x) => x).join(" | "),
    formatDateFr(s.lastVerified), s.verifiedBy,s.brandName,libelleClasse(s),s.classification?.score??'',origineClasse(s),
    (s.roadLinks??[]).map(link=>`${link.code} · ${ROAD_RELATIONS[link.relation]}`).join(' | '),
    s.situation?SITUATIONS[s.situation].libelle:'À établir', s.situation?(situationConfirmee(s)?'Oui':'Non'):'', (s.reperes??[]).map(k=>REPERES[k]).join(' | '),
    s.source?.file??'',s.source?.row??'',s.source?.deliveryDate??'',s.source?.declaredSourceDate??'',
  ])
  return [header, ...rows]
}
export function buildStationsCsv(stations:StationDTO[]):string {
  return stationExportRows(stations).map(r=>r.map(csvCell).join(';')).join('\r\n')
}

/** Télécharge un contenu texte en pièce jointe (BOM UTF-8 pour Excel). */
export function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Recherche insensible à la casse et aux accents. */
export function normalizeFr(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}
