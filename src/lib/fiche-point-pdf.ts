/**
 * PDF de la fiche d'un point (hub ou station), ou d'un lot : page de résumé puis une fiche par point.
 * Carte vectorielle (délégations, axes, cercles 1-3-5 km, stations), sans tuiles : nette et légère.
 */
import { COTES } from './cote-route'
import type { FichePoint, ObjectifPoint } from './fiche-point-types'
import { direType, SERVICES } from './registre-terrain'
import { bulletList, checkPage, createReportPdf, finish, kpiGrid, paragraph, pdfStamp, sectionTitle, table, type ReportPdf } from './report-pdf'
import { barreEchelle, boussole, chargerFormes, croise, dansLeCadre, eclaircir, emprise, pastille, projection, rgb, tracer, type Cadre } from './trous-reseau-pdf'
import { initiales } from './troncons-axe-pdf'

export type PointPdf = { titre: string; fiche: FichePoint; releve?: string; alertes?: string[] }
export const MAX_FICHES_LOT_PDF = 25

const nouvellePage = (pdf: ReportPdf) => checkPage(pdf, 10_000)
const n = (v: number) => v.toLocaleString('fr-FR')
const km = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const MILIEU: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison' }
const LECTURE: Record<ObjectifPoint, string> = { hub: 'hub de services', station: 'nouvelle station-service' }
const METHODE: Record<ObjectifPoint, string[]> = {
  hub: [
    'Garages : socle BLACK BARIL et garages ajoutés par l’enseigne. Seuls ceux vus sur place sont comptés ; les autres sont à vérifier. Le recensement n’est pas complet.',
    'Hubs : ceux que l’enseigne a ajoutés et vus ouverts.',
    'Aucune note ni verdict : les mesures sont données telles quelles, l’enseigne juge.',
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
    for (const g of f.garages?.proches ?? []) { const [a, b] = proj.point(g.lng, g.lat); if (g.vu) doc.setFillColor(61, 79, 138); else doc.setFillColor(255, 255, 255)
      doc.setDrawColor(61, 79, 138); doc.setLineWidth(0.35); doc.rect(a - 1, b - 1, 2, 2, 'FD') }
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
  const legende: string[] = doc.splitTextToSize(`Point mesuré : rond sarcelle · cercles de 1, 3 et 5 km · repère cerclé de noir : votre enseigne${f.garages ? ' · carré bleu : garage vu, vide : à vérifier' : ''} · axes : autoroute violet, nationale orange, régionale gris-bleu.`, w)
  doc.text(legende, x, ly)
  pdf.cursor.y = ly + 2 + legende.length * 3
}

/** Une fiche complète : repères, carte, tableaux. Reprise par les dossiers de terrain et de hub. */
export function dessinerFiche(pdf: ReportPdf, p: PointPdf, formes: Formes) {
  const f = p.fiche, garages3 = f.garages?.cercles.find(c => c.km === 3)
  sectionTitle(pdf, p.titre)
  paragraph(pdf, `${f.territoire.delegation ?? 'Hors délégation'} · ${f.territoire.gouvernorat ?? '-'} · ${MILIEU[f.territoire.milieu]} · ${f.point.lat.toFixed(6)}, ${f.point.lng.toFixed(6)}${p.releve ? ` · Relevé : ${p.releve}` : ''}`, { size: 8.5, muted: true })
  kpiGrid(pdf, [
    ...(garages3 ? [{ label: 'Garages vus à 3 km', value: String(garages3.vus), sub: `${garages3.aVerifier} à vérifier` }] : [{ label: 'Votre station la plus proche', value: f.plusProcheEnseigne ? `${km(f.plusProcheEnseigne.distanceKm)} km` : '-', sub: f.plusProcheEnseigne?.nom ?? 'aucune' }]),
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
    ...(f.garages ? [['Garages vus sur place', ...f.garages.cercles.map(x => x.vus)], ['Garages à vérifier', ...f.garages.cercles.map(x => x.aVerifier)]] : []),
  ], colStyles: { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' } } })
  const reperes = [
    f.plusProcheEnseigne ? `Station de l’enseigne la plus proche : ${f.plusProcheEnseigne.nom}, ${km(f.plusProcheEnseigne.distanceKm)} km.` : 'Aucune station de l’enseigne à proximité.',
    f.plusProcheConcurrente ? `Concurrente la plus proche : ${f.plusProcheConcurrente.enseigne} ${f.plusProcheConcurrente.nom}, ${km(f.plusProcheConcurrente.distanceKm)} km.` : 'Aucune concurrente à proximité.',
    ...(f.hubs ? [f.hubs.plusProche ? `Hub de l’enseigne le plus proche : ${f.hubs.plusProche.nom}, ${km(f.hubs.plusProche.distanceKm)} km.` : 'Aucun hub de l’enseigne enregistré.'] : []),
    ...(f.corridor ? [`Le long de ${f.corridor.axe}, à 10 km : ${f.corridor.enseigne} station(s) de l’enseigne, ${f.corridor.concurrentes} concurrente(s).`] : []),
  ]
  bulletList(pdf, reperes, { size: 8.5 })
  if (f.route) {
    sectionTitle(pdf, `Sur la même route : ${f.route.axe}${f.route.cote ? `, ${COTES[f.route.cote]}` : ''}`)
    if (f.route.stations.length) table(pdf, { head: ['Station', 'Enseigne', 'Distance', 'Côté'], fontSize: 8, body: f.route.stations.slice(0, 15).map(s => [s.nom, `${s.enseigne}${s.propre ? ' (vous)' : ''}`, `${km(s.distanceKm)} km`, s.memeCote === null ? 'non établi' : s.memeCote ? 'même côté' : 'en face']) })
    else paragraph(pdf, 'Aucune station relevée à 10 km.', { size: 8.5, muted: true })
  }
  if (f.garages) {
    sectionTitle(pdf, 'Garages et ateliers autour')
    if (f.garages.services.length) paragraph(pdf, `Services proposés à 3 km, par les garages vus sur place : ${f.garages.services.map(x => `${SERVICES[x.service].toLowerCase()} (${x.nombre})`).join(', ')}.`, { size: 8.5 })
    if (f.garages.proches.length) table(pdf, { head: ['Garage', 'Type', 'État', 'Distance'], fontSize: 8, body: f.garages.proches.slice(0, 15).map(g => [g.repere, direType('GARAGE', g.type), g.vu ? 'vu sur place' : 'à vérifier', `${km(g.distanceKm)} km`]) })
    else paragraph(pdf, 'Aucun garage relevé à 5 km. Cela ne veut pas dire qu’il n’y en a pas.', { size: 8.5, muted: true })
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
    subtitle: `Étude d’emplacement · ${LECTURE[o.objectif]}`,
    metaLines: [...(o.enseigne ? [`Enseigne : ${o.enseigne}`] : []), ...(o.fichier ? [`Fichier importé : ${o.fichier}`] : []), ...(o.auteur ? [`Établi par : ${o.auteur}`] : []), `Le ${horodatage}`],
    filigrane: ['BLACK BARIL', `${ini} · ${horodatage}`],
    piedDePage: `${ini} · ${horodatage} · Tracés © contributeurs OpenStreetMap (ODbL) · Population estimée (délégations 2024)`,
  })
  if (lot) {
    sectionTitle(pdf, 'Les emplacements du lot')
    table(pdf, { head: ['N°', 'Point', 'Délégation', 'Milieu', 'Pop. 3 km', 'Ens. · conc. 3 km', hub ? 'Garages vus 3 km' : 'La vôtre la plus proche', 'Route'], fontSize: 7.5,
      body: o.points.map((p, i) => [i + 1, p.titre, p.fiche.territoire.delegation ?? '-', MILIEU[p.fiche.territoire.milieu], n(p.fiche.population[1].habitants), `${p.fiche.stations[1].enseigne} · ${p.fiche.stations[1].concurrentes}`, hub ? p.fiche.garages?.cercles[1].vus ?? '-' : p.fiche.plusProcheEnseigne ? `${km(p.fiche.plusProcheEnseigne.distanceKm)} km` : '-', p.fiche.axes[0]?.code ?? 'voirie urbaine']),
      colStyles: { 0: { halign: 'center', cellWidth: 12 }, 4: { halign: 'right' }, 5: { halign: 'center' }, 6: { halign: 'center' } } })
    if (o.points.length > MAX_FICHES_LOT_PDF) paragraph(pdf, `Fiches détaillées : les ${MAX_FICHES_LOT_PDF} premiers. L’export Excel contient tous les points.`, { size: 8, muted: true })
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
    ...METHODE[objectif],
  ], { size: 8.5 })
}
