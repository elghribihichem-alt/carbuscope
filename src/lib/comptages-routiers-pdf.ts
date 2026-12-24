import { couleurTrafic, NATURES, nombre, RAYON_COMPTAGE_KM, TRANCHES, type AnalyseTrafic, type EspaceTrafic, type FiltresTrafic, type Point } from './comptages-routiers'
import { AUTRES_ENSEIGNES, MARQUE } from './enseigne-couleurs'
import { checkPage, createReportPdf, finishReportPages, paragraph, sectionTitle, table, type ReportPdf } from './report-pdf'

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'long' })

function carte(pdf: ReportPdf, analyse: AnalyseTrafic) {
  const { doc, margin } = pdf, stations = analyse.stations.filter(s => s.point), points: Point[] = [...stations.map(s => s.point!), ...analyse.lignes.map(l => l.comptage.point), ...analyse.traces.flatMap(t => t.geometrie.flat())]
  if (!points.length) return
  const w = 74, h = 104
  checkPage(pdf, h + 18)
  sectionTitle(pdf, 'Où sont les comptages')
  const y = pdf.cursor.y, lngs = points.map(p => p[0]), lats = points.map(p => p[1])
  const ouest = Math.min(...lngs), est = Math.max(...lngs), sud = Math.min(...lats), nord = Math.max(...lats), aspect = Math.cos((sud + nord) * Math.PI / 360)
  const echelle = Math.min((w - 8) / Math.max((est - ouest) * aspect, .02), (h - 8) / Math.max(nord - sud, .02))
  const projeter = ([lng, lat]: Point): Point => [margin + w / 2 + (lng - (ouest + est) / 2) * aspect * echelle, y + h / 2 + ((sud + nord) / 2 - lat) * echelle]
  doc.setFillColor('#f4f2ed').rect(margin, y, w, h, 'F')
  doc.setLineWidth(.5).setDrawColor('#8d8a82')
  for (const t of analyse.traces) for (const ligne of t.geometrie) doc.path(ligne.map((p, i) => ({ op: i ? 'l' : 'm', c: projeter(p) }))).stroke()
  for (const s of stations) doc.setFillColor(s.own ? MARQUE : AUTRES_ENSEIGNES).circle(...projeter(s.point!), .5, 'F')
  for (const { comptage: c } of [...analyse.lignes].reverse()) {
    const p = projeter(c.point)
    doc.setLineWidth(.6).setDrawColor(couleurTrafic(c.vehicules)).setFillColor(c.nature === 'COMPTAGE' ? couleurTrafic(c.vehicules) : '#ffffff').circle(...p, 1.8, 'FD')
  }
  const x = margin + w + 10
  doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor('#14181f').text('Véhicules par jour, tous types', x, y + 5)
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  TRANCHES.forEach((t, i) => { doc.setFillColor(t.couleur).circle(x + 1.5, y + 11 + i * 6, 1.5, 'F'); doc.text(t.libelle, x + 6, y + 12 + i * 6) })
  doc.setLineWidth(.6).setDrawColor('#545d68').setFillColor('#ffffff').circle(x + 1.5, y + 43, 1.5, 'FD'); doc.text('Cercle vide : hypothèse, pas une mesure', x + 6, y + 44)
  doc.setFillColor(MARQUE).circle(x + 1.5, y + 49, .7, 'F'); doc.text('Mon réseau', x + 6, y + 50)
  doc.setFillColor(AUTRES_ENSEIGNES).circle(x + 1.5, y + 55, .7, 'F'); doc.text('Autres enseignes', x + 6, y + 56)
  pdf.cursor.y = y + h + 6
}

export function comptagesPdf(espace: EspaceTrafic, analyse: AnalyseTrafic, filtres: FiltresTrafic, nomGouv: (code: string) => string): Uint8Array {
  const { lignes } = analyse, mesures = lignes.filter(l => l.comptage.nature === 'COMPTAGE').length
  const pdf = createReportPdf({
    orientation: 'landscape', title: 'Trafic routier',
    subtitle: `${espace.enseigne} · ${filtres.gouvernorat ? nomGouv(filtres.gouvernorat) : espace.gouvernorats.length === 24 ? 'Toute la Tunisie' : 'Mon périmètre'}${filtres.axe ? ` · ${filtres.axe}` : ''}`,
    metaLines: [`Extraction du ${date.format(new Date())}`, `${mesures} comptage(s) · ${lignes.length - mesures} hypothèse(s)`],
  })
  sectionTitle(pdf, 'Comptages et hypothèses')
  if (lignes.length) table(pdf, {
    head: ['Axe et lieu', 'Gouvernorat', 'Nature', 'Véh./jour', 'Poids lourds', 'Année', 'Origine et source', espace.enseigne, 'Autres', 'Véh. par station'], fontSize: 8, rowPageBreak: 'avoid',
    body: lignes.map(({ comptage: c, miennes, autres, parStation }) => [`${c.axe} · ${c.lieu}`, nomGouv(c.gouvernorat), NATURES[c.nature], nombre(c.vehicules), c.poidsLourds === null ? '—' : `${nombre(c.poidsLourds, 1)} %`, c.annee,
      `${c.partage ? 'BLACK BARIL' : espace.enseigne}${c.source ? ` · ${c.source}` : ''}`, miennes, autres, parStation === null ? '—' : nombre(parStation)]),
    colStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } },
  })
  else paragraph(pdf, 'Aucun comptage dans cette sélection.', { muted: true })
  carte(pdf, analyse)
  const reliees = lignes.flatMap(({ comptage: c, stations }) => stations.map(({ station: s, km }) => [`${c.axe} · ${c.lieu}`, NATURES[c.nature], s.name, s.brandName, `${nombre(km, 1)} km`, nombre(c.vehicules)]))
  if (reliees.length) {
    sectionTitle(pdf, 'Stations reliées')
    table(pdf, { head: ['Comptage', 'Nature', 'Station', 'Enseigne', 'Distance', 'Véh./jour au poste'], body: reliees, fontSize: 8, rowPageBreak: 'avoid', colStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } } })
  }
  sectionTitle(pdf, 'Comment lire ces chiffres')
  paragraph(pdf, `Un comptage porte sur tous les véhicules, dans les deux sens. Une station est reliée au poste le plus proche sur le même axe, à ${RAYON_COMPTAGE_KM} km au plus à vol d’oiseau. Les stations fermées, en projet ou à position à relever ne comptent pas. « Véhicules par station » divise le trafic du poste par le nombre de stations reliées : c’est un ordre de grandeur, pas une clientèle. Une hypothèse est saisie par l’enseigne, sous sa responsabilité ; elle n’est jamais mêlée aux comptages.`, { size: 8.5, muted: true })
  finishReportPages(pdf)
  return new Uint8Array(pdf.doc.output('arraybuffer'))
}
