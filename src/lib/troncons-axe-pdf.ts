/**
 * Impression « axe gouvernorat par gouvernorat » : le tableau et le graphique en miroir, côte à côte et alignés
 * ligne à ligne comme à l'écran, sur UNE page A4 paysage, avec en-tête, filigrane, initiales, date et heure.
 */
import type { LigneAxe } from './concurrence-axes'
import { FAMILLES_AXE, SITUATIONS_AXE } from './concurrence-axes'
import { createReportPdf, finish, pdfStamp } from './report-pdf'
import { rgb } from './trous-reseau-pdf'

const n = (v: number) => v.toLocaleString('fr-FR')
const ecartTxt = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `-${n(-v)}` : '0')
export const initiales = (nom?: string | null) => (nom ?? '').split(/[\s.-]+/).filter(Boolean).slice(0, 3).map(m => m[0]!.toUpperCase()).join('') || 'BB'

export function imprimerTronconsAxe(o: { ligne: LigneAxe; ancre: string; nomEnseigne: (s: string) => string; enseignes: string[]; couleurs: (slug: string) => string; auteur?: string }) {
  const l = o.ligne, maintenant = new Date()
  const horodatage = `${maintenant.toLocaleDateString('fr-FR')} à ${maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
  const ini = initiales(o.auteur)
  const pdf = createReportPdf({
    orientation: 'landscape',
    title: `${l.code} · gouvernorat par gouvernorat`,
    subtitle: `${FAMILLES_AXE[l.famille]} · du nord au sud · ${o.nomEnseigne(o.ancre)} face à ses concurrents`,
    brandColor: '#0f7d8c',
    metaLines: [`${n(l.total)} stations sur l’axe · ${o.nomEnseigne(o.ancre)} : ${l.rang ? `${l.rang === 1 ? '1re' : `${l.rang}e`} sur ${l.enseignes}` : 'absente'}${l.premier ? ` · premier concurrent : ${o.nomEnseigne(l.premier.slug)} (${n(l.premier.n)})` : ''}`, `Imprimé par ${o.auteur ?? 'BLACK BARIL'} (${ini}) le ${horodatage}`],
    filigrane: ['BLACK BARIL', `${ini} · ${horodatage}`],
    piedDePage: `${ini} · ${horodatage} · Tracés © contributeurs OpenStreetMap (ODbL) · Nombres de stations, pas de ventes`,
  })
  const { doc } = pdf, x0 = pdf.margin, W = pdf.contentWidth, H = 210, y0 = pdf.cursor.y + 1
  const t = l.troncons, rivaux = o.enseignes.filter(e => e !== o.ancre && t.some(r => r.parEnseigne[e]))
  const disponible = H - 22 - y0 - 12
  const rowH = Math.max(5, Math.min(8, (disponible - 8) / Math.max(1, t.length))), headH = 8
  // ---- Tableau (gauche) ----
  const cols: [string, number, 'left' | 'center'][] = [['Gouvernorat', 36, 'left'], ['Situation', 32, 'left'], ['Rang', 14, 'center'], [o.nomEnseigne(o.ancre), 20, 'center'], ['1er concurrent', 32, 'center'], ['Écart', 16, 'center']]
  const tw = cols.reduce((a, c) => a + c[1], 0)
  doc.setFillColor(31, 42, 55); doc.rect(x0, y0, tw, headH, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(244, 242, 237)
  let cx = x0; for (const [lib, w, al] of cols) { doc.text(lib, al === 'center' ? cx + w / 2 : cx + 2, y0 + 5.2, { align: al }); cx += w }
  t.forEach((r, i) => {
    const y = y0 + headH + i * rowH
    if (i % 2) { doc.setFillColor(250, 248, 244); doc.rect(x0, y, tw, rowH, 'F') }
    doc.setDrawColor(232, 228, 220); doc.setLineWidth(0.2); doc.line(x0, y + rowH, x0 + tw, y + rowH)
    const yt = y + rowH / 2 + 1.2
    const sit = SITUATIONS_AXE[r.situation].libelle
    const couleurSit: Record<string, [number, number, number]> = { ABSENTE: [155, 44, 44], DOMINEE: [138, 75, 8], EQUILIBREE: [84, 93, 104], EN_TETE: [11, 101, 114], SEULE: [29, 107, 69] }
    const vals: string[] = [r.gouvernorat, sit, r.rang ? (r.rang === 1 ? '1re' : `${r.rang}e`) : '-', n(r.reference), r.premier ? `${o.nomEnseigne(r.premier.slug)} ${n(r.premier.n)}` : '-', ecartTxt(r.ecart)]
    cx = x0
    vals.forEach((v, k) => {
      const [, w, al] = cols[k]
      doc.setFont('helvetica', k === 0 || k === 5 ? 'bold' : 'normal'); doc.setFontSize(k === 4 ? 7 : 8)
      if (k === 1) doc.setTextColor(...couleurSit[r.situation]); else if (k === 5) doc.setTextColor(...(r.ecart < 0 ? [155, 44, 44] as [number, number, number] : r.ecart > 0 ? [29, 107, 69] as [number, number, number] : [52, 60, 70] as [number, number, number])); else doc.setTextColor(30, 36, 44)
      doc.text(v, al === 'center' ? cx + w / 2 : cx + 2, yt, { align: al }); cx += w
    })
  })
  doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.3); doc.rect(x0, y0, tw, headH + t.length * rowH)
  // ---- Graphique en miroir (droite), mêmes lignes ----
  const gx = x0 + tw + 8, gw = x0 + W - gx
  doc.setFillColor(250, 248, 244); doc.rect(gx, y0, gw, headH, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(84, 93, 104)
  const centre = gx + gw * 0.36, demiG = centre - gx - 10, demiD = gx + gw - centre - 12
  const max = Math.max(1, ...t.map(r => Math.max(r.reference, r.concurrents)))
  doc.text(o.nomEnseigne(o.ancre).toUpperCase(), centre - 2, y0 + 5.2, { align: 'right' }); doc.text('CONCURRENTS', centre + 2, y0 + 5.2)
  t.forEach((r, i) => {
    const y = y0 + headH + i * rowH, bh = Math.min(4.2, rowH * 0.55), by = y + (rowH - bh) / 2
    if (i % 2) { doc.setFillColor(250, 248, 244); doc.rect(gx, y, gw, rowH, 'F') }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(30, 36, 44)
    if (r.reference) { const lw = (r.reference / max) * demiG; doc.setFillColor(...rgb(o.couleurs(o.ancre))); doc.rect(centre - lw, by, lw, bh, 'F'); doc.text(n(r.reference), centre - lw - 1.5, by + bh - 0.8, { align: 'right' }) }
    let px = centre
    for (const rv of rivaux) { const v = r.parEnseigne[rv] ?? 0; if (!v) continue; const lw = (v / max) * demiD; doc.setFillColor(...rgb(o.couleurs(rv))); doc.rect(px, by, lw, bh, 'F'); px += lw }
    if (r.concurrents) doc.text(n(r.concurrents), px + 1.5, by + bh - 0.8)
  })
  doc.setDrawColor(20, 24, 31); doc.setLineWidth(0.45); doc.line(centre, y0 + headH, centre, y0 + headH + t.length * rowH)
  doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.3); doc.rect(gx, y0, gw, headH + t.length * rowH)
  // ---- Légende ----
  // Légende sous le graphique (la largeur de chaque nom est mesurée APRÈS le choix de la police),
  // passage à la ligne si elle déborde ; la note de méthode va sous le tableau, jamais sur la même ligne.
  let lx = gx, ly = y0 + headH + t.length * rowH + 6
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5)
  for (const s of [o.ancre, ...rivaux]) {
    const lib = o.nomEnseigne(s), lw = doc.getTextWidth(lib) + 4.2 + 7
    if (lx + lw > gx + gw) { lx = gx; ly += 5 }
    doc.setFillColor(...rgb(o.couleurs(s))); doc.rect(lx, ly - 2.6, 3, 3, 'F'); doc.setTextColor(52, 60, 70); doc.text(lib, lx + 4.2, ly); lx += lw
  }
  doc.setFontSize(7); doc.setTextColor(95, 107, 120)
  doc.text(doc.splitTextToSize('Rang et écart : face au premier concurrent, enseigne par enseigne. Stations « sur l’axe » (60 m ou moins) ; positions approximatives comptées selon leur adresse.', tw), x0, y0 + headH + t.length * rowH + 6)
  return finish(pdf, `black-baril-${l.code.toLowerCase()}-gouvernorats-${pdfStamp()}.pdf`)
}
