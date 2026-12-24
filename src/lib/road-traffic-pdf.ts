import { AUTRES_ENSEIGNES, MARQUE } from './enseigne-couleurs'
import { checkPage, createReportPdf, finishReportPages, paragraph, sectionTitle, table } from './report-pdf'
import { DIRECTIONS, LEVELS, MEASURE_TYPES, ROAD_CLASSES, ZONE_TYPES, postBand, trafficIndicators, trafficStroke, volumeWidth,
  type TrafficFilters, type TrafficPoint, type TrafficSelection, type TrafficWorkspace } from './road-traffic'

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'medium', timeStyle: 'short' })
const position = (point: TrafficPoint | null) => point ? point[1].toFixed(5) + ', ' + point[0].toFixed(5) : 'Non documentée'

export function roadTrafficPdf(workspace: TrafficWorkspace, selection: TrafficSelection, filters: TrafficFilters, nomGouv: (gouvernorat: string) => string = nom => nom) {
  const { segments, stations, zones, links } = selection
  const indicators = trafficIndicators(selection)
  const pdf = createReportPdf({ orientation: 'landscape', title: 'Trafic routier',
    subtitle: workspace.tenantName + ' · ' + (filters.governorate ? nomGouv(filters.governorate) : 'Gouvernorats autorisés'),
    metaLines: ['Extraction du ' + date.format(new Date()), [filters.roadClass && ROAD_CLASSES[filters.roadClass],
      filters.brand && ('Enseigne : ' + (stations.find(row => row.brandSlug === filters.brand)?.brandName ?? filters.brand)),
      filters.query && ('Recherche : ' + filters.query)].filter(Boolean).join(' · ') || 'Périmètre du référentiel filtré'] })
  const { doc, margin, contentWidth } = pdf
  const points = [
    ...segments.flatMap(row => row.geometry.flat()),
    ...segments.flatMap(row => row.measurement?.point ? [row.measurement.point] : []),
    ...stations.flatMap(row => row.point ? [row.point] : []),
    ...zones.flatMap(row => [row.point, ...(row.polygon ?? [])]),
  ]
  if (points.length) {
    checkPage(pdf, 90)
    sectionTitle(pdf, 'Carte du périmètre')
    const y = pdf.cursor.y
    const mapWidth = contentWidth * .66
    const summaryX = margin + mapWidth + 8
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity
    for (const [lng, lat] of points) {
      west = Math.min(west, lng); east = Math.max(east, lng)
      south = Math.min(south, lat); north = Math.max(north, lat)
    }
    const aspect = Math.cos((south + north) * Math.PI / 360)
    const scale = Math.min((mapWidth - 12) / Math.max((east - west) * aspect, .01), 48 / Math.max(north - south, .01))
    const project = ([lng, lat]: TrafficPoint): TrafficPoint => [
      margin + mapWidth / 2 + (lng - (west + east) / 2) * scale * aspect,
      y + 30 + ((south + north) / 2 - lat) * scale,
    ]
    doc.setFillColor('#f4f2ed').rect(margin, y, mapWidth, 60, 'F')
    for (const zone of zones) {
      if (!zone.polygon) continue
      doc.setLineWidth(.25).setDrawColor('#865595').setFillColor('#e5d9e9')
      doc.path([...zone.polygon.map((point, i) => ({ op: i ? 'l' : 'm', c: project(point) })), { op: 'h', c: [] }]).fillStroke()
    }
    for (const segment of segments) {
      doc.setLineWidth(.5).setDrawColor('#718484')
      for (const line of segment.geometry) doc.path(line.map((point, i) => ({ op: i ? 'l' : 'm', c: project(point) }))).stroke()
      if (!segment.measurement?.point) continue
      const color = trafficStroke(segment.measurement.vehicles)
      doc.setLineWidth(volumeWidth(segment.measurement.vehicles) / 5).setDrawColor(color).setFillColor(color)
      for (const line of postBand(segment)) doc.path(line.map((point, i) => ({ op: i ? 'l' : 'm', c: project(point) }))).stroke()
      doc.circle(...project(segment.measurement.point), 1.25, 'FD')
    }
    for (const station of stations) if (station.point) doc.setFillColor(station.own ? MARQUE : AUTRES_ENSEIGNES).circle(...project(station.point), .6, 'F')
    for (const zone of zones) doc.setFillColor('#865595').circle(...project(zone.point), 1, 'F')
    const measured = segments.filter(segment => segment.measurement !== null)
    doc.setTextColor('#14181f').setFont('helvetica', 'bold').setFontSize(10).text('Comptages de la sélection', summaryX, y + 5)
    doc.setFont('helvetica', 'normal').setFontSize(8).text(`${segments.length} tronçon(s) · ${stations.length} station(s) · ${zones.length} zone(s)`, summaryX, y + 12)
    measured.slice(0, 4).forEach((segment, i) => {
      const count = segment.measurement!
      const line = y + 21 + i * 8
      doc.setFillColor(trafficStroke(count.vehicles)).circle(summaryX + 1, line - .8, .9, 'F')
      doc.setTextColor('#14181f').text(`${segment.code} · ${count.vehicles} véh./j · ${count.year}`, summaryX + 5, line)
    })
    if (measured.length > 4) doc.text(`+${measured.length - 4} autre(s) dans le tableau`, summaryX, y + 56)
    if (!measured.length) doc.text('Comptages à documenter.', summaryX, y + 21)
    pdf.cursor.y = y + 65
    paragraph(pdf, 'Gris : itinéraire de contexte. Couleur sur l’axe : poste de comptage. Bleu-vert : mon réseau. Terre cuite : autres enseignes. Violet : zones. Fond de l’extrait : éléments de la sélection.', { size: 8, muted: true })
  }
  const section = (title: string, head: string[], body: (number | string)[][]) => {
    checkPage(pdf, 32)
    sectionTitle(pdf, title)
    if (body.length) table(pdf, { head, body, rowPageBreak: 'avoid', fontSize: 8.5 })
    else paragraph(pdf, 'Aucune donnée dans cette sélection.', { muted: true })
  }
  section('Tronçons et comptages',
    ['Gouvernorat', 'Axe / tronçon', 'Classe', 'Poste / millésime', 'Flux véh./j', 'Poids lourds', 'Stations liées', 'Flux / station'],
    indicators.segments.map(({segment, linked, ratio}) => [
      nomGouv(segment.governorate), segment.code + ' · ' + segment.name, ROAD_CLASSES[segment.roadClass],
      segment.measurement ? segment.measurement.post + ' · ' + segment.measurement.year + ' · ' + MEASURE_TYPES[segment.measurement.kind] : 'Non documenté',
      segment.measurement?.vehicles ?? '—', segment.measurement?.heavyPct != null ? segment.measurement.heavyPct + ' %' : '—',
      linked.size, ratio === null ? '—' : Math.round(ratio),
    ]))
  const byStation = new Map(stations.map(row => [row.id, row]))
  const bySegment = new Map(segments.map(row => [row.id, row]))
  section('Stations et services',
    ['Station', 'Enseigne / gouvernorat', 'Coordonnées', 'Références routières', 'Services documentés', 'Concurrent proche, à vol d’oiseau'],
    stations.map(row => [row.name + ' · ' + row.code, row.brandName + ' · ' + nomGouv(row.governorate), position(row.point),
      row.roadLinks?.map(link => link.code).join(', ') || '—',
      row.services.join(', ') || (row.servicesKnown ? 'Aucun service recensé' : 'Non documentés'),
      row.nearest ? row.nearest.name + ' · ' + row.nearest.km.toFixed(1) + ' km' : 'Non déterminé']))
  section('Rattachements et sens d’accès', ['Station', 'Tronçon', 'Sens', 'Source / date', ...(workspace.permissions.sales ? ['Ventes privées (L)'] : [])],
    links.map(row => {
      const line = [byStation.get(row.stationId)?.name ?? row.stationId, bySegment.get(row.segmentId)?.code ?? row.segmentId, DIRECTIONS[row.direction], row.source + ' · ' + row.observedOn]
      if (workspace.permissions.sales) line.push(row.sales ? row.sales.litres + ' L · ' + (row.sales.kind === 'ACTUAL' ? 'Réel' : 'Estimé') + ' · ' + row.sales.from + ' au ' + row.sales.to + ' · ' + row.sales.source : '—')
      return line
    }))
  section('Zones et demande locale',
    ['Zone / type / repère', 'Axes associés', 'Densité / activité / accès', 'Population et périmètre', 'Observation / source'],
    indicators.zones.map(({ zone, bordering }) => [
      zone.name + ' · ' + ZONE_TYPES[zone.zoneType] + '\n' + position(zone.point) + (zone.polygon ? ' · Périmètre d’étude' : ''),
      bordering.map(row => row.segment.code).join(', ') || '—',
      [LEVELS[zone.density], LEVELS[zone.activity], LEVELS[zone.accessibility]].join(' / '),
      zone.population ? zone.population.value + ' hab. · ' + zone.population.year + ' · ' + zone.population.scope + ' · ' + zone.population.source : 'Non documentée',
      [zone.note, zone.source, zone.observedOn].filter(Boolean).join('\n'),
    ]))
  section('Sources routières', ['Axe', 'Géométrie', 'Comptage et référence'], segments.map(row => [
    row.code, row.geometrySource, row.measurement ? [row.measurement.source, row.measurement.url, row.measurement.note].filter(Boolean).join('\n') : 'Comptage non documenté',
  ]))
  paragraph(pdf, 'Les rapports trafic/station utilisent les rattachements saisis de la sélection hors stations fermées ou en projet. Un tronçon sans rattachement doit être vérifié. Les flux de postes distincts ne sont pas additionnés.', { size: 8, muted: true })
  finishReportPages(pdf)
  return new Uint8Array(pdf.doc.output('arraybuffer'))
}
