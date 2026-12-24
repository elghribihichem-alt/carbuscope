import { checkPage, createReportPdf, finishReportPages, paragraph, sectionTitle, table, type ReportPdf } from './report-pdf'
import { REPORT_STATES, REPORT_TEMPLATES, type CenterReport } from './report-center'
import { REPORT_MAP_H, REPORT_MAP_W, REPORT_PALETTE, type ReportVisuals } from './report-visuals'

const number = new Intl.NumberFormat('fr-FR')
const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })
const formatCount = (value: number) => number.format(value).replace(/\s/g, ' ')

function drawMaps(pdf: ReportPdf, visuals: ReportVisuals) {
  const { doc, margin, contentWidth } = pdf
  const gap = 8
  const cellWidth = (contentWidth - gap * (visuals.maps.length - 1)) / visuals.maps.length
  const cellHeight = 53
  checkPage(pdf, 87)
  sectionTitle(pdf, 'Carte du réseau recensé')
  const y = pdf.cursor.y

  visuals.maps.forEach((map, index) => {
    const x = margin + (cellWidth + gap) * index
    const size = Math.min(cellWidth / REPORT_MAP_W, cellHeight / REPORT_MAP_H)
    const left = x + (cellWidth - REPORT_MAP_W * size) / 2
    const top = y + 3 + (cellHeight - REPORT_MAP_H * size) / 2
    doc.setFontSize(9).setFont('helvetica', 'bold').setTextColor('#28342c').text(map.title, x, y)
    doc.setFillColor('#f2f6f2').rect(x, y + 3, cellWidth, cellHeight, 'F')
    for (const area of map.areas) {
      const path = area.rings.flatMap(ring => [
        ...ring.map(([px, py], i) => ({ op: i ? 'l' : 'm', c: [left + px * size, top + py * size] })),
        { op: 'h', c: [] },
      ])
      if (path.length) doc.setLineWidth(0.18).setDrawColor('#527664').setFillColor('#dfeae1').path(path).fillStrokeEvenOdd()
    }
    for (const point of map.points) {
      doc.setFillColor(point.own ? REPORT_PALETTE[0] : REPORT_PALETTE[1]).circle(left + point.x * size, top + point.y * size, 0.45, 'F')
    }
    if (map.areas.length <= 8) {
      doc.setFont('helvetica', 'bold').setFontSize(7).setTextColor('#263c32')
      for (const [position, area] of map.areas.entries()) {
        if (!area.labelAt) continue
        const label = map.areas.length === 1 ? area.label : String(position + 1)
        doc.text(label, left + area.labelAt[0] * size, top + area.labelAt[1] * size, { align: 'center' })
      }
    }
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor('#53675d')
    doc.text(`${formatCount(map.omitted)} station(s) hors de l’extrait cartographique`, x, y + cellHeight + 7)
  })

  pdf.cursor.y = y + cellHeight + 13
  for (const map of visuals.maps) {
    if (map.areas.length > 1 && map.areas.length <= 8) {
      paragraph(pdf, map.areas.map((area, index) => `${index + 1} ${area.label}`).join(' · '), { size: 7.5, muted: true })
    }
  }
  const boundary = visuals.boundary
  paragraph(pdf, `Vert : mon enseigne. Terre cuite : autres enseignes. Limites administratives · ${boundary?.source ?? 'Source non renseignée'}${boundary?.receivedOn ? ' · ' + boundary.receivedOn : ''}.`, { size: 8, muted: true })
}

function drawCharts(pdf: ReportPdf, visuals: ReportVisuals) {
  const { doc, margin, contentWidth } = pdf
  const { bars, donut } = visuals
  const gap = 10
  const cellWidth = (contentWidth - gap) / 2
  const chartHeight = Math.max(52, 19 + bars.rows.length * 5.5, 16 + donut.rows.length * 6)
  checkPage(pdf, 13 + chartHeight)
  sectionTitle(pdf, 'Répartition du réseau recensé')
  const y = pdf.cursor.y
  const donutLeft = margin + cellWidth + gap
  const chartLeft = margin + 35
  const chartWidth = cellWidth - 48

  if (bars.rows.length) {
    doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor('#28342c').text(bars.title, margin, y)
    const maximum = Math.max(1, ...bars.rows.map(row => row.own + row.rivals))
    bars.rows.forEach((row, index) => {
      const line = y + 8 + index * 5.5
      const ownWidth = chartWidth * row.own / maximum
      const rivalsWidth = chartWidth * row.rivals / maximum
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor('#354334').text(row.label, margin, line)
      doc.setFillColor('#edf1ed').rect(chartLeft, line - 2.6, chartWidth, 3.2, 'F')
      if (ownWidth) doc.setFillColor(REPORT_PALETTE[0]).rect(chartLeft, line - 2.6, ownWidth, 3.2, 'F')
      if (rivalsWidth) doc.setFillColor(REPORT_PALETTE[1]).rect(chartLeft + ownWidth, line - 2.6, rivalsWidth, 3.2, 'F')
      doc.text(formatCount(row.own + row.rivals), margin + cellWidth, line, { align: 'right' })
    })
    const labelY = y + 9 + bars.rows.length * 5.5
    doc.setTextColor('#53675d').setFontSize(7.5)
    doc.text(`${bars.rows.length} sur ${bars.totalTerritories} lignes du tableau territorial`, margin, labelY)
    doc.text('Vert : mon enseigne. Terre cuite : autres enseignes.', margin, labelY + 5)
  }

  if (donut.total) {
    doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor('#28342c').text(donut.title, donutLeft, y)
    const center = { x: donutLeft + 20, y: y + 27 }
    let angle = -Math.PI / 2
    donut.rows.forEach((row, index) => {
      const end = angle + 2 * Math.PI * row.count / donut.total
      const segments = Math.max(2, Math.ceil((end - angle) * 12))
      const outline = Array.from({ length: segments + 1 }, (_, step) => {
        const a = angle + (end - angle) * step / segments
        return { op: 'l', c: [center.x + 16 * Math.cos(a), center.y + 16 * Math.sin(a)] }
      })
      doc.setFillColor(REPORT_PALETTE[index]).path([{ op: 'm', c: [center.x, center.y] }, ...outline, { op: 'h', c: [] }]).fill()
      angle = end
      const line = y + 12 + index * 6
      doc.setFillColor(REPORT_PALETTE[index]).circle(donutLeft + 43, line - 1, 1, 'F')
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor('#354334').text(row.label, donutLeft + 47, line)
      doc.text(formatCount(row.count), donutLeft + cellWidth, line, { align: 'right' })
    })
    doc.setFillColor('#ffffff').circle(center.x, center.y, 9.5, 'F')
    doc.setTextColor('#28342c').setFontSize(9).setFont('helvetica', 'bold').text(formatCount(donut.total), center.x, center.y + 1, { align: 'center' })
  }
  pdf.cursor.y = y + chartHeight
}

export function centerPdf(report: CenterReport): Uint8Array {
  const { snapshot } = report
  const pdf = createReportPdf({
    title: report.title,
    orientation: 'landscape',
    subtitle: `${REPORT_TEMPLATES[report.definition.template]} · ${REPORT_STATES[report.state]}`,
    metaLines: [
      `${snapshot.tenantName} · ${snapshot.territory}`,
      `Photographie du ${date.format(new Date(snapshot.at))} · ${snapshot.period}`,
      `Auteur ${report.author} · version ${report.version}`,
    ],
  })
  if (snapshot.visuals?.maps.length) drawMaps(pdf, snapshot.visuals)
  if (snapshot.visuals && (snapshot.visuals.bars.rows.length || snapshot.visuals.donut.total)) drawCharts(pdf, snapshot.visuals)
  checkPage(pdf, 34)
  sectionTitle(pdf, 'Données et sources')
  paragraph(pdf, snapshot.source, { muted: true })
  if (!snapshot.visuals?.maps.length) paragraph(pdf, 'Aucun extrait cartographique dans cette photographie des données.', { size: 8, muted: true })
  for (const section of snapshot.sections) {
    checkPage(pdf, 34)
    sectionTitle(pdf, section.title)
    if (section.rows.length) table(pdf, { head: section.columns, body: section.rows, fontSize: 8.5, rowPageBreak: 'avoid' })
    else paragraph(pdf, 'Aucune donnée documentée dans cette sélection.', { muted: true })
  }
  sectionTitle(pdf, 'Traçabilité')
  const trace = [...snapshot.notes, `Empreinte des données : ${report.hash}`]
  if (snapshot.visuals?.boundary) trace.push(`Version du découpage : ${snapshot.visuals.boundary.version}`)
  paragraph(pdf, trace.join('\n'), { size: 8, muted: true })
  finishReportPages(pdf)
  return new Uint8Array(pdf.doc.output('arraybuffer'))
}

export function centerPdfResponse(report: CenterReport) {
  return new Response(new Uint8Array(centerPdf(report)), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="black-baril-rapport-${report.id}.pdf"`,
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
  } })
}
