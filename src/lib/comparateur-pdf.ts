'use client'
/**
 * Comparateur de stations en PDF (13 déc. 2026) — remplace l'export serveur
 * descriptif : constats, lecture (concurrence, territoire, état), carte commune,
 * services et sources. Même en-tête, filigrane et pied de page que les autres
 * rapports BLACK BARIL. Paysage : jusqu'à six stations côte à côte.
 */
import { createReportPdf, finish, paragraph, sectionTitle, table, checkPage, chargerImagePdf } from './report-pdf'
import { chargerFormes, projection, emprise, croise, tracer, pastille, boussole, barreEchelle, dansLeCadre, rgb, type Cadre } from './trous-reseau-pdf'
import { lireComparaison } from './lecture-comparaison'
import { comparisonRows } from './station-comparison'
import { positionExploitable, positionPrecise } from './proximite-stations'
import { compteDansLeReseau } from './statut-station'
import { stationFieldKnown } from './station-source'
import { casseNomStation } from './libelles-station'
import { couleurEnseigne } from './enseigne-couleurs'
import type { StationDTO } from './types'
import { brandLogoSource } from '@/components/shell/brand-logo'

const dateHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'long', timeStyle: 'short' })
function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export async function telechargerComparaison(o: { stations: StationDTO[]; reseau: StationDTO[]; auteur: string; espace: { slug: string; nom: string } }) {
  if (o.stations.length < 2) throw new Error('Sélectionnez au moins deux stations.')
  const [formes, logoBB, logoEspace, populations] = await Promise.all([
    chargerFormes(), chargerImagePdf('/images/black-baril-mark.svg'), chargerImagePdf(brandLogoSource(o.espace.slug)),
    fetch('/api/geography/population', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => j?.populations ?? null).catch(() => null),
  ])
  const lecture = lireComparaison(o.stations, o.reseau, o.espace, populations)
  const modele = comparisonRows(o.stations)
  const genereLe = dateHeure.format(new Date())
  const noms = o.stations.map(s => `${casseNomStation(s.name)}\n${s.brandName} · ${s.code}`)
  const pdf = createReportPdf({
    title: `Comparaison de ${o.stations.length} stations`, subtitle: o.stations.map(s => casseNomStation(s.name)).join(' · '),
    orientation: 'landscape', brandColor: '#0f7d8c', logoGauche: logoBB, logoDroite: { image: logoEspace, libelle: o.espace.nom },
    piedDePage: `Généré par BLACK BARIL pour ${o.espace.nom} · ${o.auteur} · ${genereLe}`,
    filigrane: [`${o.espace.nom} · Diffusion restreinte`, `${o.auteur} · ${genereLe}`],
    metaLines: [`Généré par ${o.auteur} le ${genereLe}`, `Repère : moyenne du réseau ${o.espace.nom}`],
  })

  sectionTitle(pdf, 'Ce qu’il faut retenir')
  if (!lecture.constats.length) paragraph(pdf, 'Aucun écart marquant entre les stations comparées.', { size: 9, muted: true })
  for (const c of lecture.constats) paragraph(pdf, `${c.ton === 'alerte' ? 'Point d’attention · ' : c.ton === 'atout' ? 'Atout · ' : ''}${c.texte}`, { size: 9.5, bold: c.ton === 'alerte' })

  // Le tableau de lecture ne commence pas en bas de page : sinon trois lignes seulement y tiennent.
  checkPage(pdf, 95)
  sectionTitle(pdf, 'Lecture comparée')
  table(pdf, { head: ['Critère', ...noms, `Moyenne ${o.espace.nom}`], fontSize: 7.8, rowPageBreak: 'avoid',
    colStyles: { 0: { cellWidth: 46 } },
    body: lecture.lignes.map(l => [`${l.groupe} · ${l.libelle}`, ...l.valeurs, l.moyenne ?? '-']) })

  // Carte commune : stations comparées (grandes pastilles cerclées) et concurrents à 2 km.
  pdf.doc.addPage(); pdf.cursor.y = 20
  sectionTitle(pdf, 'Carte commune · stations comparées et concurrents à 2 km')
  const situees = o.stations.filter(positionExploitable)
  if (situees.length) {
    const voisins = o.reseau.filter(v => positionPrecise(v) && !o.stations.some(s => s.id === v.id) && compteDansLeReseau(v.status, stationFieldKnown(v, 'status'))
      && situees.some(s => v.brandSlug !== s.brandSlug && distanceKm(s.lat, s.lng, v.lat, v.lng) <= 2))
    const points: [number, number][] = [...situees, ...voisins].map(s => [s.lng, s.lat])
    const e = emprise(points, 0.15)
    const cadre: Cadre = { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h: pdf.doc.internal.pageSize.getHeight() - pdf.cursor.y - 30 }
    const { doc } = pdf
    doc.setFillColor(250, 249, 246); doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.25); doc.rect(cadre.x, cadre.y, cadre.w, cadre.h, 'FD')
    const proj = projection(e, { x: cadre.x + 3, y: cadre.y + 3, w: cadre.w - 6, h: cadre.h - 6 })
    dansLeCadre(pdf, cadre, () => { if (formes) for (const f of formes.delegations.values()) if (croise(e, f.polygones)) tracer(pdf, proj, f.polygones, null, [214, 209, 199], 0.2) })
    for (const v of voisins) { const [x, y] = proj.point(v.lng, v.lat); pastille(pdf, x, y, rgb(couleurEnseigne(v.brandSlug)), 1.3) }
    situees.forEach((s, i) => {
      const [x, y] = proj.point(s.lng, s.lat)
      pastille(pdf, x, y, rgb(couleurEnseigne(s.brandSlug)), 2.8, [20, 24, 31])
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(255, 255, 255); doc.text(String(i + 1), x, y + 1, { align: 'center' })
      doc.setTextColor(20, 24, 31); doc.text(casseNomStation(s.name), x + 4, y - 3)
    })
    boussole(pdf, cadre.x + cadre.w - 6, cadre.y + 5)
    barreEchelle(pdf, proj, cadre.x + 6, cadre.y + cadre.h - 5)
    pdf.cursor.y = cadre.y + cadre.h + 5
    paragraph(pdf, `Grandes pastilles numérotées : stations comparées. Petites pastilles : stations d’autres enseignes à moins de 2 km de l’une d’elles (${voisins.length}). Couleur = enseigne.`, { size: 8, muted: true })
  } else paragraph(pdf, 'Aucune position exploitable : carte indisponible.', { muted: true })

  pdf.doc.addPage(); pdf.cursor.y = 20
  sectionTitle(pdf, 'Services')
  table(pdf, { head: ['Service', ...noms], fontSize: 7.8, rowPageBreak: 'avoid', colStyles: { 0: { cellWidth: 46 } },
    body: modele.services.map(r => [r.label, ...r.states.map(s => s === 'yes' ? 'Oui' : s === 'no' ? 'Non' : '?')]) })
  paragraph(pdf, 'Oui : présent · Non : absence renseignée · ? : non renseigné (une absence de mention n’est pas une absence confirmée).', { size: 7.5, muted: true })
  sectionTitle(pdf, 'Sources et qualité')
  table(pdf, { head: ['Critère', ...noms], fontSize: 7.5, rowPageBreak: 'avoid', colStyles: { 0: { cellWidth: 46 } },
    body: [...modele.summary.filter(r => ['category', 'road', 'hours', 'traffic', 'reviews'].includes(r.key)), ...modele.provenance].map(r => [r.label, ...r.values]) })
  paragraph(pdf, 'Comparaison factuelle : aucun score de performance n’est déduit. Distances à vol d’oiseau ; les stations dont l’état n’est pas établi sont comptées comme présentes.', { size: 7.5, muted: true })

  return finish(pdf, `black-baril-comparaison-${o.stations.length}-stations-${new Date().toISOString().slice(0, 10)}.pdf`)
}
