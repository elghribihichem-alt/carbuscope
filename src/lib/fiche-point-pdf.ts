/**
 * PDF de la fiche d'un point (hub ou station), ou d'un lot : page de classement puis une fiche par point.
 * Carte vectorielle (délégations, axes, cercles 1-3-5 km, stations), sans tuiles : nette et légère.
 */
import { COTES } from './cote-route'
import type { Evaluation, FichePoint, ObjectifPoint, QualiteDonnee } from './fiche-point-types'
import { bulletList, checkPage, createReportPdf, finish, kpiGrid, paragraph, pdfStamp, sectionTitle, table, type ReportPdf } from './report-pdf'
import { barreEchelle, boussole, chargerFormes, croise, dansLeCadre, eclaircir, emprise, pastille, projection, rgb, tracer, type Cadre } from './trous-reseau-pdf'
import { initiales } from './troncons-axe-pdf'

export type PointPdf = { titre: string; fiche: FichePoint; releve?: string; alertes?: string[] }
export const MAX_FICHES_LOT_PDF = 25

const nouvellePage = (pdf: ReportPdf) => checkPage(pdf, 10_000)
const n = (v: number) => v.toLocaleString('fr-FR')
const km = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const QUALITE: Record<QualiteDonnee, string> = { REEL: 'réel', ESTIME: 'estimé', DEMONSTRATION: 'démonstration', INDISPONIBLE: 'indisponible' }
const VERDICT: Record<Evaluation['verdict'], string> = { FAVORABLE: 'Favorable', A_ETUDIER: 'À étudier', DEFAVORABLE: 'Défavorable', INSUFFISANT: 'Données insuffisantes' }
const MILIEU: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison' }
const LECTURE: Record<ObjectifPoint, string> = { hub: 'hub de services', station: 'nouvelle station-service' }
const METHODE: Record<ObjectifPoint, string[]> = {
  hub: [
    'Qualité : seules les données réelles ou estimées depuis une source réelle sont notées ; les données de démonstration et indisponibles sont affichées sans être notées.',
    'Poids : population 30, accès 20, synergie 20, concurrence des services 20, éloignement des autres hubs 10.',
    'Verdict : favorable à 70 ou plus, à étudier de 45 à 69, défavorable sous 45, données insuffisantes sous 40 points de poids réels.',
  ],
  station: [
    'Même route : axe numéroté à 300 m ou moins du terrain ; stations du même axe à 10 km au plus. Le côté vient de la position, à vérifier sur place ; à moins de 10 m du tracé, il n’est pas donné.',
    'Aucune note ni verdict : les mesures sont données telles quelles, l’enseigne juge.',
  ],
}

export type Formes = Awaited<ReturnType<typeof chargerFormes>>

function cercle(lat: number, lng: number, rKm: number): [number, number][] {
  const k = Math.cos(lat * Math.PI / 180)
  return Array.from({ length: 73 }, (_, i) => { const a = i / 72 * 2 * Math.PI; return [lng + Math.cos(a) * rKm / (111.32 * k), lat + Math.sin(a) * rKm / 110.57] as [number, number] })
}

function carte(pdf: ReportPdf, cadre: Cadre, f: FichePoint, formes: Formes) {
  const { doc } = pdf, { x, y, w, h } = cadre, { lat, lng } = f.point
  const e = emprise(cercle(lat, lng, 5.4), 0.02)
  const proj = projection(e, cadre)
  doc.setFillColor(250, 248, 244); doc.rect(x, y, w, h, 'F')
  dansLeCadre(pdf, cadre, () => {
    if (formes) {
      for (const d of formes.delegations.values()) if (croise(e, d.polygones)) tracer(pdf, proj, d.polygones, [255, 255, 255], [214, 209, 199], 0.2)
      for (const g of formes.gouvernorats) if (croise(e, g)) tracer(pdf, proj, g, null, [170, 163, 150], 0.45)
    }
    for (const t of f.traces) {
      const c = t.famille === 'A' ? [122, 63, 176] : t.famille === 'RN' || t.famille === 'X' ? [217, 115, 78] : [95, 125, 149]
      doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(t.famille === 'A' ? 1.1 : 0.85)
      for (const l of t.lignes) { l.forEach(([a, b], i) => { const [px, py] = proj.point(a, b); if (i) doc.lineTo(px, py); else doc.moveTo(px, py) }); doc.stroke() }
    }
    doc.setDrawColor(15, 125, 140); doc.setLineWidth(0.35); doc.setLineDashPattern([1.6, 1.2], 0)
    for (const r of [1, 3, 5]) { cercle(lat, lng, r).forEach(([a, b], i) => { const [px, py] = proj.point(a, b); if (i) doc.lineTo(px, py); else doc.moveTo(px, py) }); doc.stroke() }
    doc.setLineDashPattern([], 0)
    for (const v of [...f.voisines].sort((a, b) => Number(a.propre) - Number(b.propre))) { const [a, b] = proj.point(v.lng, v.lat); pastille(pdf, a, b, rgb(v.couleur), v.propre ? 1.7 : 1.3, v.propre ? [20, 24, 31] : [255, 255, 255]) }
    const [px, py] = proj.point(lng, lat)
    doc.setFillColor(15, 125, 140); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.6); doc.circle(px, py, 2.3, 'FD')
    doc.setFillColor(255, 255, 255); doc.circle(px, py, 0.7, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(15, 101, 114)
    for (const r of [1, 3, 5]) { const [a, b] = proj.point(lng, lat + r / 110.57); doc.text(`${r} km`, a + 1, b + 2.6) }
  })
  doc.setDrawColor(...eclaircir([20, 24, 31], 0.55)); doc.setLineWidth(0.3); doc.rect(x, y, w, h)
  boussole(pdf, x + w - 7, y + 6)
  doc.setFillColor(255, 255, 255); doc.rect(x + 3, y + h - 9, 34, 7, 'F'); barreEchelle(pdf, proj, x + 6, y + h - 4)
  // Légende sous la carte
  let ly = y + h + 4.5
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(84, 93, 104)
  const enseignes = new Map<string, string>(); for (const v of f.voisines) enseignes.set(v.enseigne, v.couleur)
  let lx = x
  for (const [nom, c] of enseignes) { pastille(pdf, lx + 1.4, ly - 0.9, rgb(c), 1.3); doc.text(nom, lx + 3.6, ly); lx += doc.getTextWidth(nom) + 8 }
  ly += 4
  doc.text('Point évalué : rond sarcelle · cercles de 1, 3 et 5 km · repère cerclé de noir : votre enseigne · axes : autoroute violet, nationale orange, régionale gris-bleu.', x, ly)
  pdf.cursor.y = ly + 5
}

/** Une fiche complète : repères, carte, tableaux. Reprise par le dossier d'une demande de terrain. */
export function dessinerFiche(pdf: ReportPdf, p: PointPdf, formes: Formes) {
  const f = p.fiche, e = f.evaluation
  sectionTitle(pdf, p.titre)
  paragraph(pdf, `${f.territoire.delegation ?? 'Hors délégation'} · ${f.territoire.gouvernorat ?? '-'} · ${MILIEU[f.territoire.milieu]} · ${f.point.lat.toFixed(6)}, ${f.point.lng.toFixed(6)}${p.releve ? ` · Relevé : ${p.releve}` : ''}`, { size: 8.5, muted: true })
  kpiGrid(pdf, [
    ...(e ? [{ label: 'Score hub de services', value: e.score == null ? '-' : `${e.score}/100`, sub: VERDICT[e.verdict] }] : [{ label: 'Votre station la plus proche', value: f.plusProcheEnseigne ? `${km(f.plusProcheEnseigne.distanceKm)} km` : '-', sub: f.plusProcheEnseigne?.nom ?? 'aucune' }]),
    { label: 'Population à 3 km', value: n(f.population[1].habitants), sub: 'estimée' },
    { label: 'Enseigne · concurrentes à 3 km', value: `${f.stations[1].enseigne} · ${f.stations[1].concurrentes}` },
    { label: 'Accès', value: f.axes[0] ? f.axes[0].code : 'Voirie urbaine', sub: f.axes[0] ? `${f.axes[0].relation === 'SUR_AXE' ? 'sur l’axe' : 'à proximité'} · ${n(f.axes[0].distanceM)} m` : 'aucun axe numéroté à 600 m' },
  ])
  checkPage(pdf, 100)
  carte(pdf, { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h: 88 }, f, formes)
  table(pdf, { head: ['Autour du point', 'à 1 km', 'à 3 km', 'à 5 km'], body: [
    ['Population estimée', ...f.population.map(x => n(x.habitants))],
    ['Stations de l’enseigne', ...f.stations.map(x => x.enseigne)],
    ['Stations concurrentes', ...f.stations.map(x => x.concurrentes)],
  ], colStyles: { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' } } })
  const reperes = [
    f.plusProcheEnseigne ? `Station de l’enseigne la plus proche : ${f.plusProcheEnseigne.nom}, ${km(f.plusProcheEnseigne.distanceKm)} km.` : 'Aucune station de l’enseigne à proximité.',
    f.plusProcheConcurrente ? `Concurrente la plus proche : ${f.plusProcheConcurrente.enseigne} ${f.plusProcheConcurrente.nom}, ${km(f.plusProcheConcurrente.distanceKm)} km.` : 'Aucune concurrente à proximité.',
    f.hubs.plusProche ? `Hub de l’enseigne le plus proche : ${f.hubs.plusProche.nom}, ${km(f.hubs.plusProche.distanceKm)} km.` : 'Aucun hub réel de l’enseigne enregistré.',
    ...(f.corridor ? [`Le long de ${f.corridor.axe}, à 10 km : ${f.corridor.enseigne} station(s) de l’enseigne, ${f.corridor.concurrentes} concurrente(s).`] : []),
  ]
  bulletList(pdf, reperes, { size: 8.5 })
  if (f.route) {
    sectionTitle(pdf, `Sur la même route : ${f.route.axe}${f.route.cote ? `, ${COTES[f.route.cote]}` : ''}`)
    if (f.route.stations.length) table(pdf, { head: ['Station', 'Enseigne', 'Distance', 'Côté'], fontSize: 8, body: f.route.stations.slice(0, 15).map(s => [s.nom, `${s.enseigne}${s.propre ? ' (vous)' : ''}`, `${km(s.distanceKm)} km`, s.memeCote === null ? 'non établi' : s.memeCote ? 'même côté' : 'en face']) })
    else paragraph(pdf, 'Aucune station relevée à 10 km.', { size: 8.5, muted: true })
  }
  if (e) {
    checkPage(pdf, 50)
    table(pdf, { head: ['Critère', 'Qualité', 'Note', 'Poids', 'Explication'], fontSize: 7.5, body: e.criteres.filter(c => c.poids > 0 || c.cle === 'parc').map(c => [
      c.libelle, QUALITE[c.qualite], c.note == null ? 'non noté' : `${c.note}/100`, c.poids, c.explication]),
      colStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 20 }, 2: { halign: 'center', cellWidth: 16 }, 3: { halign: 'center', cellWidth: 12 } } })
    paragraph(pdf, `${e.poidsAppliques} points de poids sur 100 reposent sur des données réelles ou estimées depuis une source réelle ; les critères non notés sont exclus et les poids restants rééchelonnés.`, { size: 8, muted: true })
  }
  const alertes = [...(p.alertes ?? []), ...f.avertissements]
  if (alertes.length) { sectionTitle(pdf, 'Points d’attention'); bulletList(pdf, alertes, { size: 8.5 }) }
}

export async function telechargerFichesPoints(o: { objectif: ObjectifPoint; points: PointPdf[]; auteur?: string; enseigne?: string; fichier?: string }) {
  const formes = await chargerFormes().catch(() => null)
  const maintenant = new Date(), horodatage = `${maintenant.toLocaleDateString('fr-FR')} à ${maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
  const ini = initiales(o.auteur), hub = o.objectif === 'hub', lot = o.points.length > 1
  const pdf = createReportPdf({
    title: lot ? `Lot de ${o.points.length} emplacements candidats` : `Fiche du point · ${o.points[0].titre}`,
    subtitle: hub ? `Simulation d’implantation · lecture « ${LECTURE.hub} »` : `Étude de terrain · ${LECTURE.station}`,
    metaLines: [...(o.enseigne ? [`Enseigne : ${o.enseigne}`] : []), ...(o.fichier ? [`Fichier importé : ${o.fichier}`] : []), ...(o.auteur ? [`Établi par : ${o.auteur}`] : []), `Le ${horodatage}`],
    filigrane: ['BLACK BARIL', `${ini} · ${horodatage}`],
    piedDePage: `${ini} · ${horodatage} · Tracés © contributeurs OpenStreetMap (ODbL) · Population estimée (délégations 2024)`,
  })
  if (lot) {
    sectionTitle(pdf, hub ? 'Classement' : 'Les terrains du lot')
    table(pdf, { head: [hub ? 'Rang' : 'N°', 'Point', 'Délégation', 'Milieu', 'Pop. 3 km', 'Ens. · conc. 3 km', ...(hub ? ['Score', 'Verdict'] : ['La vôtre la plus proche', 'Route'])], fontSize: 7.5,
      body: o.points.map((p, i) => [i + 1, p.titre, p.fiche.territoire.delegation ?? '-', MILIEU[p.fiche.territoire.milieu], n(p.fiche.population[1].habitants), `${p.fiche.stations[1].enseigne} · ${p.fiche.stations[1].concurrentes}`, ...(hub ? [p.fiche.evaluation?.score ?? '-', p.fiche.evaluation ? VERDICT[p.fiche.evaluation.verdict] : '-'] : [p.fiche.plusProcheEnseigne ? `${km(p.fiche.plusProcheEnseigne.distanceKm)} km` : '-', p.fiche.axes[0]?.code ?? 'voirie urbaine'])]),
      colStyles: { 0: { halign: 'center', cellWidth: 12 }, 4: { halign: 'right' }, 5: { halign: 'center' }, 6: { halign: 'center' } } })
    if (o.points.length > MAX_FICHES_LOT_PDF) paragraph(pdf, `Fiches détaillées : les ${MAX_FICHES_LOT_PDF} premiers${hub ? ' du classement' : ''}. L’export Excel contient tous les points.`, { size: 8, muted: true })
  }
  o.points.slice(0, MAX_FICHES_LOT_PDF).forEach((p, i) => { if (lot || i) nouvellePage(pdf); dessinerFiche(pdf, p, formes) })
  nouvellePage(pdf)
  dessinerMethode(pdf, o.objectif)
  const nom = lot ? `lot-${o.points.length}-points` : o.points[0].titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'point'
  return finish(pdf, `black-baril-fiche-${o.objectif}-${nom}-${pdfStamp()}.pdf`)
}

export function dessinerMethode(pdf: ReportPdf, objectif: ObjectifPoint) {
  sectionTitle(pdf, 'Méthode')
  bulletList(pdf, [
    'Toutes les mesures partent du point : cercles de 1, 3 et 5 km à vol d’oiseau.',
    'Population : population 2024 des délégations, répartie selon la surface couverte par chaque cercle. Estimation, sous-estimée pour les villes situées dans une délégation vaste ; à remplacer par la couche des cités.',
    'Milieu : densité de la délégation et stations voisines, en attendant la couche des cités.',
    'Stations : référentiel BLACK BARIL, positions fiables seulement, en service ou état non établi. Les positions approximatives ne sont ni comptées ni dessinées.',
    'Axes : tracés OpenStreetMap ; « sur l’axe » à 60 m ou moins, « à proximité » jusqu’à 600 m.',
    'Hubs : sites enregistrés comme « hub existant » ; les hubs de démonstration sont écartés.',
    ...METHODE[objectif],
  ], { size: 8.5 })
}
