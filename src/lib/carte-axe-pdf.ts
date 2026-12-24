/**
 * Carte d'un axe, A4 portrait, « vite fait » : le tracé de l'axe et les stations du réseau sélectionné.
 * Vectorielle (aucune tuile de fond), donc nette à l'impression et légère. Les chiffres détaillés
 * restent dans les rapports de l'onglet « Par axe ».
 */
import type { StationDTO } from './types'
import { createReportPdf, finish, pdfStamp, type ReportPdf } from './report-pdf'
import { barreEchelle, boussole, chargerFormes, croise, dansLeCadre, eclaircir, emprise, pastille, projection, rgb, tracer, type Cadre } from './trous-reseau-pdf'

export type Ligne = [number, number][]

export async function telechargerCarteAxe(o: { code: string; classe: string; stations: StationDTO[]; ancreSlug: string; ancreNom: string; auteur?: string }) {
  const [formes, lignes] = await Promise.all([
    chargerFormes(),
    fetch(`/api/roads?code=${encodeURIComponent(o.code)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((j: { roads?: { lignes: Ligne[] }[] } | null) => j?.roads?.flatMap(r => r.lignes) ?? []).catch(() => [] as Ligne[]),
  ])
  const parEnseigne = new Map<string, { nom: string; couleur: string; n: number }>()
  for (const s of o.stations) { const k = s.brandSlug ?? '?'; const e = parEnseigne.get(k) ?? { nom: s.brandName, couleur: s.brandColor, n: 0 }; e.n++; parEnseigne.set(k, e) }
  const pdf = createReportPdf({
    title: `Carte de l’axe ${o.code}`,
    subtitle: `${o.classe} · ${o.stations.length} station${o.stations.length > 1 ? 's' : ''} du réseau sélectionné`,
    brandColor: '#0f7d8c',
    metaLines: [`Enseigne de référence : ${o.ancreNom}`, ...(o.auteur ? [`Établie par : ${o.auteur}`] : []), `Le ${new Date().toLocaleDateString('fr-FR')}`],
    piedDePage: 'Tracé © contributeurs OpenStreetMap (ODbL) · Stations : référentiel BLACK BARIL',
  })
  const { doc } = pdf
  const x = pdf.margin, w = pdf.contentWidth, y = pdf.cursor.y + 2, h = 297 - 30 - y - 18
  const cadre: Cadre = { x, y, w, h }
  await dessinerCarteAxe(pdf, cadre, lignes, o.stations, o.ancreSlug, formes)
  // Légende
  let lx = x, ly = y + h + 7
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
  for (const [slug, en] of [...parEnseigne].sort((a, b) => (a[0] === o.ancreSlug ? -1 : 0) - (b[0] === o.ancreSlug ? -1 : 0) || b[1].n - a[1].n)) {
    const lib = `${en.nom} : ${en.n}`
    pastille(pdf, lx + 1.6, ly - 1.1, rgb(en.couleur), 1.6, slug === o.ancreSlug ? [20, 24, 31] : [255, 255, 255])
    doc.setTextColor(52, 60, 70); doc.text(lib, lx + 4.5, ly)
    lx += doc.getTextWidth(lib) + 11
    if (lx > x + w - 30) { lx = x; ly += 5.5 }
  }
  doc.setDrawColor(15, 125, 140); doc.setLineWidth(1.1); doc.line(lx, ly - 1.1, lx + 7, ly - 1.1); doc.setTextColor(52, 60, 70); doc.text(`Axe ${o.code}`, lx + 9, ly)
  doc.setFontSize(7); doc.setTextColor(95, 107, 120)
  doc.text('Repère cerclé de noir : enseigne de référence. Stations à position approximative non représentées.', x, ly + 5.5)
  return finish(pdf, `black-baril-carte-axe-${o.code.toLowerCase()}-${pdfStamp()}.pdf`)
}

/** Dessin vectoriel d'un axe et de ses stations dans un cadre (fond, gouvernorats, tracé, stations, cadre, boussole, échelle). */
export async function dessinerCarteAxe(pdf: ReportPdf, cadre: Cadre, lignes: Ligne[], stations: StationDTO[], ancreSlug: string, formes: Awaited<ReturnType<typeof chargerFormes>>) {
  const { doc } = pdf
  const { x, y, w, h } = cadre
  const o = { stations, ancreSlug }
  const pts = o.stations.map(s => [s.lng, s.lat] as [number, number])
  const e = emprise(pts.length > 1 ? pts : [...pts, ...lignes.flat()], 0.12)
  const proj = projection(e, cadre)
  doc.setFillColor(250, 248, 244); doc.rect(x, y, w, h, 'F')
  dansLeCadre(pdf, cadre, () => {
    if (formes) for (const g of formes.gouvernorats) if (croise(e, g)) tracer(pdf, proj, g, [255, 255, 255], [205, 199, 188], 0.25)
    // Tracé de l'axe : chaque tronçon séparément, jamais relié au suivant
    doc.setDrawColor(15, 125, 140); doc.setLineWidth(1.1)
    for (const l of lignes) {
      let px = NaN, py = NaN
      l.forEach(([lng, lat], i) => { const [a, b] = proj.point(lng, lat); if (i === 0) { doc.moveTo(a, b); px = a; py = b; return } if (i < l.length - 1 && Math.hypot(a - px, b - py) < 0.4) return; doc.lineTo(a, b); px = a; py = b })
      doc.stroke()
    }
    // Stations : concurrentes d'abord, enseigne de référence par-dessus, cerclée de noir
    const tri = [...o.stations].sort((a, b) => (a.brandSlug === o.ancreSlug ? 1 : 0) - (b.brandSlug === o.ancreSlug ? 1 : 0))
    // Taille des repères selon la densité : sur un axe entier (RN1, 100 stations) les gros repères se recouvrent.
    const [rRef, rAutre] = o.stations.length > 60 ? [1.25, 0.95] : o.stations.length > 25 ? [1.55, 1.2] : [2.1, 1.6]
    for (const s of tri) { const [a, b] = proj.point(s.lng, s.lat); const ref = s.brandSlug === o.ancreSlug; pastille(pdf, a, b, rgb(s.brandColor), ref ? rRef : rAutre, ref ? [20, 24, 31] : [255, 255, 255]) }
  })
  doc.setDrawColor(...eclaircir([20, 24, 31], 0.55)); doc.setLineWidth(0.3); doc.rect(x, y, w, h)
  boussole(pdf, x + w - 7, y + 6)
  doc.setFillColor(255, 255, 255); doc.rect(x + 3, y + h - 9, 34, 7, 'F'); barreEchelle(pdf, proj, x + 6, y + h - 4)
}
