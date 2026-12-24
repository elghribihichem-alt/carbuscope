'use client'
/**
 * Rapport PDF « Trous du réseau » — généré dans le navigateur (jsPDF).
 *
 * Deux formats, au choix du tenant :
 *   - DÉTAILLÉ : synthèse, carte nationale par délégation, puis une fiche
 *     cartographiée pour chaque délégation où la concurrence est présente et
 *     l'enseigne absente ou dominée ; le reste en annexe.
 *   - LÉGER : synthèse, carte nationale et tableaux, sans fiches.
 *
 * Les cartes sont dessinées en vectoriel à partir du référentiel administratif
 * (/api/geography/boundaries) : aucun fond de carte tiers, aucune image
 * téléchargée, un fichier léger et net à l'impression.
 *
 * Mêmes calculs que l'écran (analyserTrous) : le PDF ne peut pas dire autre
 * chose que ce que le tenant voit.
 */
import { createReportPdf, finish, kpiGrid, paragraph, sectionTitle, table, checkPage, chargerImagePdf, type ReportPdf } from './report-pdf'
import { brandLogoSource } from '@/components/shell/brand-logo'
import { SEUIL_DOMINATION, SITUATIONS, type AnalyseTrous, type LigneDelegation, type SituationDelegation } from './trous-reseau'
import { couleurEnseigne } from './enseigne-couleurs'
import { positionExploitable } from './proximite-stations'
import { casseNomStation } from './libelles-station'
import { stationFieldKnown } from './station-source'
import { STATUS_LABELS, type StationDTO } from './types'

export type ModeRapportTrous = 'detaille' | 'leger'
export type OptionsRapportTrous = {
  analyse: AnalyseTrous
  mode: ModeRapportTrous
  ancreSlug: string
  ancreNom: string
  enseignesComparees: string[]
  perimetre: string
  chargeLe: string
  version: string
  /** Nom de la personne qui génère le rapport. */
  auteur: string
}

export type Rgb = [number, number, number]
export type Anneau = [number, number][]
export type Forme = { cle: string; gouvernorat: string; nom: string; polygones: Anneau[][] }

const COULEUR_SITUATION: Record<SituationDelegation, string> = { ABSENTE: '#a62044', DOMINEE: '#9a6408', EQUILIBREE: '#6b7480', SEULE: '#0f4e34' }
const nombre = new Intl.NumberFormat('fr-FR')
const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'long', timeStyle: 'short' })

export function rgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [95, 107, 120]
  const v = parseInt(m[1], 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
export const eclaircir = (c: Rgb, t: number): Rgb => c.map(v => Math.round(v + (255 - v) * t)) as Rgb
export const km = (v: number) => v < 1 ? `${nombre.format(Math.round(v * 100) * 10)} m` : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`
const etat = (s: StationDTO) => s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status') ? 'À établir' : STATUS_LABELS[s.status] ?? s.status
const detailConcurrents = (l: LigneDelegation) => l.parEnseigne.map(e => `${e.nom} ${e.nombre}`).join(' · ') || '-'

// ---------------------------------------------------------------------------
// Référentiel administratif → formes par délégation
// ---------------------------------------------------------------------------
type Collection = { features: { properties: { code: string; name: string; parentCode: string | null }; geometry: { type: string; coordinates: unknown } }[] }

function polygones(geometrie: { type: string; coordinates: unknown }): Anneau[][] {
  if (geometrie.type === 'Polygon') return [geometrie.coordinates as Anneau[]]
  if (geometrie.type === 'MultiPolygon') return geometrie.coordinates as Anneau[][]
  return []
}

export async function chargerFormes(): Promise<{ delegations: Map<string, Forme>; gouvernorats: Anneau[][][] } | null> {
  try {
    const [g, d] = await Promise.all(['governorate', 'delegation'].map(async level => {
      const r = await fetch(`/api/geography/boundaries?level=${level}`, { cache: 'no-store' })
      if (!r.ok) throw new Error('Référentiel administratif indisponible.')
      return (await r.json()).collection as Collection
    }))
    const nomParCode = new Map(g.features.map(f => [f.properties.code, f.properties.name]))
    const delegations = new Map<string, Forme>()
    for (const f of d.features) {
      const gouvernorat = nomParCode.get(f.properties.parentCode ?? '') ?? ''
      const cle = f.properties.code  // même clé que cleDelegStation : le code officiel
      delegations.set(cle, { cle, gouvernorat, nom: f.properties.name, polygones: polygones(f.geometry) })
    }
    return { delegations, gouvernorats: g.features.map(f => polygones(f.geometry)) }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Dessin cartographique
// ---------------------------------------------------------------------------
export type Cadre = { x: number; y: number; w: number; h: number }
export type Emprise = { ouest: number; sud: number; est: number; nord: number }

export function projection(emprise: Emprise, cadre: Cadre) {
  const k = Math.cos(((emprise.sud + emprise.nord) / 2) * Math.PI / 180)
  const largeur = (emprise.est - emprise.ouest) * k, hauteur = emprise.nord - emprise.sud
  const echelle = Math.min(cadre.w / largeur, cadre.h / hauteur)
  const dx = cadre.x + (cadre.w - largeur * echelle) / 2, dy = cadre.y + (cadre.h - hauteur * echelle) / 2
  return {
    point: (lng: number, lat: number): [number, number] => [dx + (lng - emprise.ouest) * k * echelle, dy + (emprise.nord - lat) * echelle],
    /** millimètres par kilomètre */
    mmParKm: echelle / 111.195,
  }
}

export function emprise(points: [number, number][], marge = 0.08): Emprise {
  let ouest = Infinity, sud = Infinity, est = -Infinity, nord = -Infinity
  for (const [lng, lat] of points) { ouest = Math.min(ouest, lng); est = Math.max(est, lng); sud = Math.min(sud, lat); nord = Math.max(nord, lat) }
  const mx = Math.max(est - ouest, 0.02) * marge, my = Math.max(nord - sud, 0.02) * marge
  return { ouest: ouest - mx, sud: sud - my, est: est + mx, nord: nord + my }
}
export const sommets = (polys: Anneau[][]) => polys.flatMap(p => p[0] ?? [])
export const croise = (a: Emprise, polys: Anneau[][]) => sommets(polys).some(([lng, lat]) => lng >= a.ouest && lng <= a.est && lat >= a.sud && lat <= a.nord)

export function tracer(pdf: ReportPdf, proj: ReturnType<typeof projection>, polys: Anneau[][], remplissage: Rgb | null, trait: Rgb, epaisseur: number) {
  const { doc } = pdf
  doc.setLineWidth(epaisseur)
  doc.setDrawColor(...trait)
  if (remplissage) doc.setFillColor(...remplissage)
  for (const poly of polys) {
    for (const anneau of poly) {
      // Décimation : un sommet à moins de 0,3 mm du précédent n'apporte rien à
      // l'impression et alourdit le fichier (les contours sont redessinés à chaque fiche).
      let px = NaN, py = NaN
      anneau.forEach(([lng, lat], i) => {
        const [x, y] = proj.point(lng, lat)
        if (i === 0) { doc.moveTo(x, y); px = x; py = y; return }
        if (i < anneau.length - 1 && Math.hypot(x - px, y - py) < 0.3) return
        doc.lineTo(x, y); px = x; py = y
      })
      doc.close()
    }
    if (remplissage) doc.fillStrokeEvenOdd(); else doc.stroke()
  }
}

/** Dessine dans un cadre : tout ce qui déborde (contours voisins) est coupé au bord du cadre. */
export function dansLeCadre(pdf: ReportPdf, cadre: Cadre, dessin: () => void) {
  const { doc } = pdf
  doc.saveGraphicsState()
  doc.rect(cadre.x, cadre.y, cadre.w, cadre.h, null as unknown as string)
  doc.clip()
  doc.discardPath()
  try { dessin() } finally { doc.restoreGraphicsState() }
}

export function boussole(pdf: ReportPdf, x: number, y: number) {
  const { doc } = pdf
  doc.setDrawColor(60, 66, 74); doc.setFillColor(60, 66, 74); doc.setLineWidth(0.3)
  doc.triangle(x, y, x - 1.6, y + 4.2, x + 1.6, y + 4.2, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(60, 66, 74)
  doc.text('N', x, y - 1, { align: 'center' })
}

export function barreEchelle(pdf: ReportPdf, proj: ReturnType<typeof projection>, x: number, y: number) {
  const { doc } = pdf
  const choix = [0.5, 1, 2, 5, 10, 20, 50, 100].find(v => v * proj.mmParKm >= 14) ?? 100
  const l = choix * proj.mmParKm
  doc.setDrawColor(60, 66, 74); doc.setLineWidth(0.4)
  doc.line(x, y, x + l, y); doc.line(x, y - 1, x, y + 1); doc.line(x + l, y - 1, x + l, y + 1)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(60, 66, 74)
  doc.text(km(choix), x + l / 2, y - 1.6, { align: 'center' })
}

export function pastille(pdf: ReportPdf, x: number, y: number, couleur: Rgb, rayon: number, contour: Rgb = [255, 255, 255]) {
  pdf.doc.setFillColor(...couleur); pdf.doc.setDrawColor(...contour); pdf.doc.setLineWidth(0.35)
  pdf.doc.circle(x, y, rayon, 'FD')
}

function legendeSituations(pdf: ReportPdf, y: number) {
  const { doc } = pdf
  let x = pdf.margin
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5)
  for (const s of Object.keys(SITUATIONS) as SituationDelegation[]) {
    doc.setFillColor(...eclaircir(rgb(COULEUR_SITUATION[s]), 0.35)); doc.setDrawColor(...rgb(COULEUR_SITUATION[s])); doc.setLineWidth(0.3)
    doc.rect(x, y - 2.6, 4, 3, 'FD')
    doc.setTextColor(40, 44, 50); doc.text(SITUATIONS[s].libelle, x + 5.5, y)
    x += 30
  }
  doc.setFillColor(255, 255, 255); doc.setDrawColor(190, 186, 176); doc.rect(x, y - 2.6, 4, 3, 'FD')
  doc.text('Aucune station recensée', x + 5.5, y)
}

/** Carte nationale : chaque délégation colorée selon la situation de l'enseigne. */
function carteNationale(pdf: ReportPdf, formes: NonNullable<Awaited<ReturnType<typeof chargerFormes>>>, lignes: LigneDelegation[], reperes: LigneDelegation[]) {
  const { doc } = pdf
  const hauteurPage = doc.internal.pageSize.getHeight()
  const cadre: Cadre = { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h: hauteurPage - pdf.cursor.y - 38 }
  const toutes = [...formes.delegations.values()]
  const proj = projection(emprise(toutes.flatMap(f => sommets(f.polygones)), 0.02), cadre)
  const parCle = new Map(lignes.map(l => [l.cle, l]))
  for (const f of toutes) {
    const l = parCle.get(f.cle)
    tracer(pdf, proj, f.polygones, l ? eclaircir(rgb(COULEUR_SITUATION[l.situation]), 0.35) : [255, 255, 255], [214, 209, 199], 0.12)
  }
  for (const g of formes.gouvernorats) tracer(pdf, proj, g, null, [90, 96, 104], 0.3)
  // Repères numérotés : les plus fortes absences, renvoyées au tableau qui suit.
  reperes.forEach((l, i) => {
    const f = formes.delegations.get(l.cle)
    if (!f) return
    const pts = sommets(f.polygones), [x, y] = proj.point(pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length)
    pastille(pdf, x, y, rgb(COULEUR_SITUATION.ABSENTE), 2.4)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(255, 255, 255)
    doc.text(String(i + 1), x, y + 0.9, { align: 'center' })
  })
  boussole(pdf, cadre.x + cadre.w - 6, cadre.y + 4)
  barreEchelle(pdf, proj, cadre.x + 4, cadre.y + cadre.h - 4)
  pdf.cursor.y = cadre.y + cadre.h + 6
  legendeSituations(pdf, pdf.cursor.y)
  pdf.cursor.y += 6
  const nonPlacees = lignes.filter(l => !formes.delegations.has(l.cle))
  if (nonPlacees.length) paragraph(pdf, `${nonPlacees.length} délégation(s) dont le nom ne correspond pas au référentiel administratif ne sont pas coloriées : ${nonPlacees.slice(0, 12).map(l => `${l.delegation} (${l.gouvernorat})`).join(', ')}${nonPlacees.length > 12 ? '…' : ''}. Elles restent dans les tableaux.`, { size: 7.5, muted: true })
}

/** Fiche cartographiée d'une délégation. */
function carteDelegation(pdf: ReportPdf, l: LigneDelegation, formes: Awaited<ReturnType<typeof chargerFormes>>, ancreSlug: string) {
  const { doc } = pdf
  const forme = formes?.delegations.get(l.cle)
  const situees = l.stations.map(x => x.station).filter(positionExploitable)
  const points: [number, number][] = [...situees.map(s => [s.lng, s.lat] as [number, number]), ...(forme ? sommets(forme.polygones) : [])]
  if (l.stationAncre && positionExploitable(l.stationAncre)) points.push([l.stationAncre.lng, l.stationAncre.lat])
  const cadre: Cadre = { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h: 74 }
  doc.setFillColor(250, 249, 246); doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.25)
  doc.rect(cadre.x, cadre.y, cadre.w, cadre.h, 'FD')
  if (points.length) {
    const e = emprise(points, 0.12), proj = projection(e, { x: cadre.x + 3, y: cadre.y + 3, w: cadre.w - 6, h: cadre.h - 6 })
    dansLeCadre(pdf, cadre, () => {
      if (formes) for (const f of formes.delegations.values()) if (f !== forme && croise(e, f.polygones)) tracer(pdf, proj, f.polygones, null, [214, 209, 199], 0.2)
      if (forme) tracer(pdf, proj, forme.polygones, eclaircir(rgb(COULEUR_SITUATION[l.situation]), 0.82), rgb(COULEUR_SITUATION[l.situation]), 0.5)
    })
    // Liaison vers la station de l'enseigne la plus proche
    if (l.stationAncre && positionExploitable(l.stationAncre) && situees.some(s => s.brandSlug !== ancreSlug)) {
      const rivales = situees.filter(s => s.brandSlug !== ancreSlug)
      const [cx, cy] = proj.point(rivales.reduce((t, s) => t + s.lng, 0) / rivales.length, rivales.reduce((t, s) => t + s.lat, 0) / rivales.length)
      const [ax, ay] = proj.point(l.stationAncre.lng, l.stationAncre.lat)
      doc.setDrawColor(...rgb(couleurEnseigne(ancreSlug))); doc.setLineWidth(0.4); doc.setLineDashPattern([1.2, 0.8], 0)
      doc.line(cx, cy, ax, ay); doc.setLineDashPattern([], 0)
      if (l.plusProche) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...rgb(couleurEnseigne(ancreSlug)))
        doc.text(km(l.plusProche.distanceKm), (cx + ax) / 2 + 1.5, (cy + ay) / 2 - 1.2)
      }
      doc.setDrawColor(255, 255, 255); doc.setFillColor(...rgb(couleurEnseigne(ancreSlug))); doc.setLineWidth(0.4)
      doc.rect(ax - 1.8, ay - 1.8, 3.6, 3.6, 'FD')
    }
    // Stations aux coordonnées identiques : disposées en couronne autour du point commun.
    const groupes = new Map<string, StationDTO[]>()
    for (const s of situees) { const k = `${s.lat.toFixed(5)}|${s.lng.toFixed(5)}`; groupes.set(k, [...(groupes.get(k) ?? []), s]) }
    for (const groupe of groupes.values()) {
      const [x0, y0] = proj.point(groupe[0].lng, groupe[0].lat)
      if (groupe.length > 1) { doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.2); doc.circle(x0, y0, 3.6, 'S') }
      groupe.sort((a, b) => Number(a.brandSlug === ancreSlug) - Number(b.brandSlug === ancreSlug)).forEach((s, i) => {
        const a = groupe.length > 1 ? (2 * Math.PI * i) / groupe.length : 0, r = groupe.length > 1 ? 3.6 : 0
        pastille(pdf, x0 + r * Math.cos(a), y0 + r * Math.sin(a), rgb(couleurEnseigne(s.brandSlug)), s.brandSlug === ancreSlug ? 2 : 1.5)
      })
      if (groupe.length > 1) { doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(60, 66, 74); doc.text(`${groupe.length} au même point`, x0 + 5, y0 - 4) }
    }
    boussole(pdf, cadre.x + cadre.w - 6, cadre.y + 5)
    barreEchelle(pdf, proj, cadre.x + 6, cadre.y + cadre.h - 5)
  } else {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(95, 107, 120)
    doc.text('Aucune position exploitable pour cette délégation.', cadre.x + cadre.w / 2, cadre.y + cadre.h / 2, { align: 'center' })
  }
  pdf.cursor.y = cadre.y + cadre.h + 4
  // Légende des enseignes présentes
  const presentes = [...new Map(l.stations.map(x => [x.station.brandSlug ?? '?', x.station.brandName])).entries()]
  let x = pdf.margin
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
  for (const [slug, nom] of presentes) {
    pastille(pdf, x + 1.5, pdf.cursor.y - 1, rgb(couleurEnseigne(slug)), 1.4, rgb(couleurEnseigne(slug)))
    doc.setTextColor(40, 44, 50); doc.text(nom, x + 4, pdf.cursor.y); x += Math.max(24, doc.getTextWidth(nom) + 10)
  }
  if (l.stationAncre) { doc.setFillColor(...rgb(couleurEnseigne(ancreSlug))); doc.rect(x, pdf.cursor.y - 2.6, 3, 3, 'F'); doc.setTextColor(40, 44, 50); doc.text('Station de l’enseigne la plus proche', x + 4.5, pdf.cursor.y) }
  pdf.cursor.y += 5
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------
export async function telechargerRapportTrous(o: OptionsRapportTrous) {
  const { analyse, ancreNom, ancreSlug, mode } = o
  const [formes, logoBlackBaril, logoEnseigne] = await Promise.all([chargerFormes(), chargerImagePdf('/images/black-baril-mark.svg'), chargerImagePdf(brandLogoSource(ancreSlug))])
  const genereLe = date.format(new Date())
  const pdf = createReportPdf({
    logoGauche: logoBlackBaril,
    logoDroite: { image: logoEnseigne, libelle: ancreNom },
    piedDePage: `Généré par BLACK BARIL pour ${ancreNom} · ${o.auteur} · ${genereLe}`,
    filigrane: [`${ancreNom} · Diffusion restreinte`, `${o.auteur} · ${genereLe}`],
    title: `Trous du réseau · ${ancreNom}`,
    subtitle: o.perimetre,
    metaLines: [
      `Rapport ${mode === 'detaille' ? 'détaillé' : 'léger'} · enseignes comparées : ${o.enseignesComparees.join(', ') || 'aucune'}`,
      `Données chargées le ${date.format(new Date(o.chargeLe))} · référence ${o.version.slice(0, 12)}`,
      `Généré par ${o.auteur} le ${genereLe}`,
    ],
  })
  const absentes = analyse.lignes.filter(l => l.situation === 'ABSENTE'), dominees = analyse.lignes.filter(l => l.situation === 'DOMINEE')
  const rivalesAbsentes = absentes.reduce((t, l) => t + l.concurrents, 0)
  const distances = absentes.flatMap(l => l.plusProche ? [l.plusProche.distanceKm] : [])
  const moyenne = distances.length ? distances.reduce((t, v) => t + v, 0) / distances.length : null

  // 1. Synthèse
  sectionTitle(pdf, 'Synthèse')
  kpiGrid(pdf, [
    { label: 'Délégations où l’enseigne est absente', value: nombre.format(analyse.totaux.ABSENTE), sub: `${nombre.format(rivalesAbsentes)} stations concurrentes y opèrent` },
    { label: 'Délégations dominées', value: nombre.format(analyse.totaux.DOMINEE), sub: `concurrents au moins ${SEUIL_DOMINATION} fois plus nombreux` },
    { label: 'Délégations équilibrées', value: nombre.format(analyse.totaux.EQUILIBREE), sub: 'présence comparable' },
    { label: 'Délégations où l’enseigne est seule', value: nombre.format(analyse.totaux.SEULE), sub: 'aucun concurrent retenu' },
  ])
  paragraph(pdf, `${ancreNom} est absente de ${nombre.format(analyse.totaux.ABSENTE)} délégations où opèrent ${nombre.format(rivalesAbsentes)} stations concurrentes${moyenne !== null ? ` ; la station ${ancreNom} la plus proche s’y trouve en moyenne à ${km(moyenne)} du centre de ces stations` : ''}. Elle est dominée dans ${nombre.format(analyse.totaux.DOMINEE)} autres et seule dans ${nombre.format(analyse.totaux.SEULE)}, sur ${nombre.format(analyse.lignes.length)} délégations où au moins une station est recensée.`)

  const top = absentes.slice(0, 10)
  sectionTitle(pdf, 'Les dix plus fortes absences')
  table(pdf, { head: ['N°', 'Gouvernorat', 'Délégation', 'Concurrents', 'Détail', `${ancreNom} la plus proche`], rowPageBreak: 'avoid',
    colStyles: { 0: { cellWidth: 9, halign: 'center' }, 3: { halign: 'right', cellWidth: 22 } },
    body: top.map((l, i) => [i + 1, l.gouvernorat, l.delegation, l.concurrents, detailConcurrents(l), l.plusProche ? `${km(l.plusProche.distanceKm)} · ${l.plusProche.nom}` : '-']) })
  if (dominees.length) {
    sectionTitle(pdf, 'Les dix délégations les plus dominées')
    table(pdf, { head: ['Gouvernorat', 'Délégation', ancreNom, 'Concurrents', 'Détail'], rowPageBreak: 'avoid',
      colStyles: { 2: { halign: 'right', cellWidth: 18 }, 3: { halign: 'right', cellWidth: 22 } },
      body: dominees.slice(0, 10).map(l => [l.gouvernorat, l.delegation, l.reference, l.concurrents, detailConcurrents(l)]) })
  }

  // 2. Carte nationale
  pdf.doc.addPage(); pdf.cursor.y = 20
  sectionTitle(pdf, 'Carte nationale par délégation')
  if (formes) carteNationale(pdf, formes, analyse.lignes, top)
  else paragraph(pdf, 'Le référentiel administratif n’a pas pu être chargé : la carte nationale est omise. Les tableaux restent complets.', { muted: true })

  // 3. Fiches (rapport détaillé uniquement)
  const fiches = mode === 'detaille' ? [...absentes, ...dominees] : []
  if (fiches.length) {
    pdf.doc.addPage(); pdf.cursor.y = 20
    sectionTitle(pdf, `Fiches par délégation · ${fiches.length} délégation(s) absente(s) ou dominée(s)`)
    paragraph(pdf, 'Une fiche par délégation où la concurrence est présente et l’enseigne absente ou dominée, des plus fortes concurrences aux plus faibles. La carte montre les stations de la délégation et, en carré, la station de l’enseigne la plus proche.', { size: 8.5, muted: true })
    fiches.forEach((l, i) => {
      if (i > 0) { pdf.doc.addPage(); pdf.cursor.y = 20 }
      checkPage(pdf, 140)
      sectionTitle(pdf, `${l.delegation} · ${l.gouvernorat}`)
      paragraph(pdf, `${SITUATIONS[l.situation].libelle} · ${ancreNom} : ${l.reference} station(s) · concurrents : ${l.concurrents} (${detailConcurrents(l)})${l.plusProche ? ` · ${ancreNom} la plus proche : ${l.plusProche.nom}, à ${km(l.plusProche.distanceKm)}` : ''}${l.nonVerifiees ? ` · ${l.nonVerifiees} état(s) non établi(s)` : ''}.`, { size: 9, bold: true })
      carteDelegation(pdf, l, formes, ancreSlug)
      table(pdf, { head: ['Station', 'Enseigne', 'État', 'Services', `${ancreNom} la plus proche`], rowPageBreak: 'avoid',
        colStyles: { 3: { halign: 'right', cellWidth: 18 } },
        body: l.stations.map(({ station: s, ancreKm }) => [`${casseNomStation(s.name)}\n${s.code}`, s.brandName, etat(s),
          stationFieldKnown(s, 'services') || s.services.length ? s.services.length : 'n.r.',
          s.brandSlug === ancreSlug ? 'Station de référence' : ancreKm === null ? 'Position à compléter' : km(ancreKm)]) })
    })
  }

  // 4. Annexe
  pdf.doc.addPage(); pdf.cursor.y = 20
  const annexe = mode === 'detaille' ? analyse.lignes.filter(l => l.situation === 'EQUILIBREE' || l.situation === 'SEULE') : analyse.lignes
  sectionTitle(pdf, mode === 'detaille' ? 'Annexe · délégations équilibrées et délégations où l’enseigne est seule' : 'Annexe · toutes les délégations')
  table(pdf, { head: ['Gouvernorat', 'Délégation', 'Situation', ancreNom, 'Concurrents', 'Détail'], rowPageBreak: 'avoid', fontSize: 7.5,
    colStyles: { 3: { halign: 'right', cellWidth: 16 }, 4: { halign: 'right', cellWidth: 20 } },
    body: annexe.map(l => [l.gouvernorat, l.delegation, SITUATIONS[l.situation].libelle, l.reference, l.concurrents, detailConcurrents(l)]) })

  // 5. Méthode
  sectionTitle(pdf, 'Méthode et limites')
  paragraph(pdf, `Une délégation est « absente » quand au moins une station d’une enseigne comparée y est recensée et aucune de ${ancreNom} ; « dominée » quand ${ancreNom} est présente mais que les concurrents comptent au moins ${SEUIL_DOMINATION} fois plus de stations ; « seule » quand aucun concurrent retenu n’y figure ; « équilibrée » dans les autres cas.`, { size: 8.5 })
  paragraph(pdf, 'Les nombres sont des nombres de stations, jamais des volumes de vente. Les stations dont l’état n’est pas établi sont comptées comme présentes et signalées. La distance à la station de l’enseigne la plus proche est mesurée à vol d’oiseau depuis le centre des stations concurrentes de la délégation, dans tout le réseau de l’enseigne.', { size: 8.5 })
  paragraph(pdf, `Une délégation sans aucune station n’apparaît pas dans ce rapport : elle relève des Zones blanches d’Opportunity Radar.${analyse.sansDelegation ? ` ${analyse.sansDelegation} station(s) sans délégation renseignée ne sont pas classées.` : ''}${analyse.horsCalcul ? ` ${analyse.horsCalcul} station(s) Staroil sont hors calcul : leur position est à relever.` : ''} Les délégations sont rapprochées du référentiel administratif par leur nom ; une variante d’écriture peut empêcher ce rapprochement.`, { size: 8.5 })
  paragraph(pdf, `Périmètre : ${o.perimetre}. Référence des données : ${o.version}.`, { size: 7.5, muted: true })

  return finish(pdf, `black-baril-trous-reseau-${ancreSlug}-${new Date().toISOString().slice(0, 10)}-${mode}.pdf`)
}
