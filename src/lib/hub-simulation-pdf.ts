'use client'

import { createReportPdf, finish, paragraph, sectionTitle, table, type ReportPdf } from './report-pdf'
import {
  HUB_SIM_LEVELS, HUB_SIM_LIMIT, HUB_SIM_METHOD, hubDistanceLabel, hubPointColor, hubRadiusLabel, hubSimulationReason,
  type HubCoordinates, type HubSimulationResult,
} from './hub-simulation'

const count = new Intl.NumberFormat('fr-FR')
const stamp = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })
const ownColor = [0, 107, 89] as const
const rivalColor = [169, 74, 35] as const

function drawMap(pdf: ReportPdf, result: HubSimulationResult) {
  const { doc } = pdf
  const { points } = result
  const approximate = !result.input.placement && !result.eligible
  const radius = result.input.radius
  const origin = points[0]
  const metreX = 111_195 * Math.cos(origin.lat * Math.PI / 180)
  const metres = (point: HubCoordinates) => ({ x: (point.lng - origin.lng) * metreX, y: (origin.lat - point.lat) * 111_195 })
  const centres = points.map(metres)
  const minX = Math.min(...centres.map(point => point.x)) - radius
  const maxX = Math.max(...centres.map(point => point.x)) + radius
  const minY = Math.min(...centres.map(point => point.y)) - radius
  const maxY = Math.max(...centres.map(point => point.y)) + radius
  const top = pdf.cursor.y, width = 182, height = 67, left = 14
  const scale = Math.min((width - 17) / (maxX - minX), (height - 14) / (maxY - minY))
  const project = (position: HubCoordinates) => {
    const point = metres(position)
    return { x: left + width / 2 + (point.x - (minX + maxX) / 2) * scale, y: top + height / 2 + (point.y - (minY + maxY) / 2) * scale }
  }
  doc.setFillColor(248, 250, 247)
  doc.setDrawColor(221, 228, 222)
  doc.rect(left, top, width, height, 'FD')
  doc.setLineWidth(0.55)
  points.forEach((point, index) => {
    const centre = project(point)
    doc.setDrawColor(hubPointColor(index, approximate))
    doc.setLineDashPattern(index ? [1.5, 1] : [], 0)
    doc.circle(centre.x, centre.y, radius * scale, 'S')
  })
  for (const point of points) {
    const centre = project(point)
    for (const link of point.links) {
      const marker = project(link)
      const color = link.own ? ownColor : rivalColor
      doc.setDrawColor(color[0], color[1], color[2])
      doc.setLineWidth(link.own ? 0.45 : 0.24)
      doc.setLineDashPattern(link.own ? [] : [1.1, 0.7], 0)
      doc.line(centre.x, centre.y, marker.x, marker.y)
      doc.setFillColor(color[0], color[1], color[2])
      doc.circle(marker.x, marker.y, 0.8, 'F')
    }
  }
  doc.setLineDashPattern([], 0)
  points.forEach((point, index) => {
    const centre = project(point)
    doc.setFillColor(hubPointColor(index, approximate))
    doc.circle(centre.x, centre.y, 2.1, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.text(String(index + 1), centre.x, centre.y + 0.8, { align: 'center' })
  })
  doc.setTextColor(68, 69, 64)
  doc.setFontSize(7)
  doc.text('N', left + 6, top + 6, { align: 'center' })
  doc.setDrawColor(68, 69, 64)
  doc.line(left + 6, top + 7, left + 6, top + 11.5)
  doc.line(left + 5, top + 8.2, left + 6, top + 7)
  doc.line(left + 7, top + 8.2, left + 6, top + 7)
  pdf.cursor.y = top + height + 5
  paragraph(pdf, 'Vert continu : réseau de l’enseigne. Terre cuite en pointillé : stations rivales. Chaque cercle reprend la couleur du point numéroté.', { size: 7.5, muted: true })
}

export function downloadHubSimulationPdf(result: HubSimulationResult) {
  const { input } = result
  const pdf = createReportPdf({
    title: 'Implantation d’un hub de services', subtitle: `${result.tenantName} · ${result.territoryName}`,
    metaLines: [
      `${HUB_SIM_LEVELS[input.level]} · Rayon de ${hubRadiusLabel(input.radius)} à vol d’oiseau`,
      `Seuils : ${input.own} station(s) du réseau · ${result.rivalsAvailable ? `${input.rivals} rivale(s)` : 'rivales hors périmètre'}`,
      `${result.scopeLabel} · Données calculées le ${stamp.format(new Date(result.generatedAt))}`,
    ],
  })
  const summary = result.input.placement ? `${result.points.length} point(s) placé(s) sur la carte` : result.eligible ? `${result.points.length} point(s) à prospecter` : 'Aucun point ne satisfait les seuils'
  const covered = result.points.length ? ` · ${result.uniqueOwn} du réseau${result.rivalsAvailable ? ` · ${result.uniqueRivals} rivale(s)` : ''} comptées une seule fois` : ''
  paragraph(pdf, summary + covered, { bold: true })
  if (!result.input.placement && result.eligible && result.points.length === 1) paragraph(pdf, 'Aucun second point admissible n’ajoute de station à la couverture.', { size: 8, muted: true })
  if (result.points.length) {
    sectionTitle(pdf, result.input.placement || result.eligible ? 'Carte de couverture' : 'Carte de la zone approchante')
    drawMap(pdf, result)
  } else {
    paragraph(pdf, 'Aucun point routier exploitable avec les données et le rayon choisis.')
  }
  sectionTitle(pdf, 'Parc automobile et méthode')
  table(pdf, { head: ['Gouvernorat', 'Véhicules', 'Source et mise à jour'], rowPageBreak: 'avoid', body: result.fleet.map(row => [
    row.governorate, row.vehicles === null ? 'Non renseigné' : `${count.format(row.vehicles)}${row.estimated ? ' (estim.)' : ''}`,
    `${row.source}${row.updatedOn ? ` · Modifié le ${row.updatedOn}` : ''}`,
  ]) })
  paragraph(pdf, `${HUB_SIM_METHOD} · ${result.input.placement ? 'Placement sur la carte' : `${count.format(result.testedPoints)} positions routières évaluées · Pas de grille initial ${result.gridStepM} m`} · ${HUB_SIM_LIMIT}`, { size: 8, muted: true })
  paragraph(pdf, `Limites : ${result.dataset.source} · ${result.dataset.receivedOn} · ${result.dataset.version}. Réseau visible : ${result.excluded.status} station(s) exclue(s) pour leur statut, ${result.excluded.position} pour leur position, ${result.excluded.positionQuality} pour des coordonnées approximatives ou partagées. Les stations sont comptées par distance individuelle. Leurs rattachements affichés sont calculés depuis les coordonnées. Les statuts incertains sont signalés.`, { size: 8, muted: true })
  paragraph(pdf, `Référence stations : ${result.referenceVersion.slice(0, 16)}. Empreinte du rapport : ${result.snapshot.slice(0, 16)}.`, { size: 8, muted: true })

  for (const [index, point] of result.points.entries()) {
    sectionTitle(pdf, result.input.placement || result.eligible ? `Hub ${index + 1} - Point à prospecter` : 'Meilleure zone approchante')
    const place = [point.governorate, point.delegation].filter(Boolean).join(' · ')
    paragraph(pdf, `${place} · ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)} · ${point.own} du réseau${result.rivalsAvailable ? ` · ${point.rivals} rivale(s) · ${point.rivalBrands} enseigne(s) rivale(s)` : ''}. ${hubSimulationReason(point, result, index)}`)
    paragraph(pdf, `${point.road.name} · ${point.road.classification} · OpenStreetMap / Protomaps, ${point.road.sourceDate}${result.input.placement && point.road.distanceM ? ` · Alignement sur l’axe ${point.road.distanceM} m` : ''}`, { size: 8, muted: true })
    table(pdf, {
      head: ['Station / référence', 'Enseigne et rôle', 'Localisation', 'Distance', 'Source'], rowPageBreak: 'avoid',
      colStyles: { 0: { cellWidth: 37 }, 1: { cellWidth: 26 }, 2: { cellWidth: 66 }, 3: { cellWidth: 17 }, 4: { cellWidth: 36 } },
      body: point.links.map(link => [
        `${link.name}\n${link.code}`, `${link.brand}\n${link.own ? 'Recommandation possible' : 'Rivale'}${link.status === 'UNKNOWN' ? '\nStatut à confirmer' : ''}`,
        [[link.governorate, link.delegation].filter(Boolean).join(' / ') || 'Territoire cartographique à confirmer', link.address, `${link.lat.toFixed(5)}, ${link.lng.toFixed(5)}`].filter(Boolean).join('\n'),
        hubDistanceLabel(link.distanceM), [link.source, link.sourceDate].filter(Boolean).join('\n') || 'Non renseignée',
      ]),
    })
  }
  return finish(pdf, `black-baril-simulation-hubs-${result.generatedAt.slice(0, 10)}.pdf`)
}
