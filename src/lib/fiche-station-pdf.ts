'use client'
/**
 * Fiche station en PDF — une page par station (13 déc. 2026).
 *
 * Contenu de chaque fiche : identité, carte vectorielle du voisinage (5 km),
 * concurrence, territoire (population 2024 et situation de la délégation),
 * services, journal d'état, source et vérification.
 * Mêmes calculs que l'écran (proximité, trous du réseau) ; mêmes en-tête,
 * filigrane et pied de page que le rapport des Trous du réseau.
 */
import { createReportPdf, finish, paragraph, table, checkPage, chargerImagePdf, placerImage, type ReportPdf, type PdfImage } from './report-pdf'
import { chargerFormes, projection, emprise, croise, tracer, pastille, boussole, barreEchelle, dansLeCadre, rgb, km, type Cadre } from './trous-reseau-pdf'
import { analyserTrous, SITUATIONS, type AnalyseTrous } from './trous-reseau'
import { calculerProximites, positionApprochee, positionExploitable, positionPrecise, type ProximiteStation } from './proximite-stations'
import { compteDansLeReseau } from './statut-station'
import { stationFieldKnown } from './station-source'
import { cleDelegStation, nomDelegStation, nomGouvStation } from './territoire/station'
import { casseNomStation } from './libelles-station'
import { couleurEnseigne } from './enseigne-couleurs'
import { STATUS_LABELS, SERVICE_LABELS, type StationDTO } from './types'
import { brandLogoSource } from '@/components/shell/brand-logo'

export type OptionsFiches = {
  stations: StationDTO[]
  /** Tout le référentiel chargé (toutes enseignes) : voisinage et situation des délégations. */
  reseau: StationDTO[]
  auteur: string
  /** Enseigne de l'espace connecté (logo à droite du bandeau). */
  espace: { slug: string; nom: string }
}

type Evenement = { occurredOn: string; status: string; newBrand: string | null; source: string; actorName: string; portee: 'SOCLE' | 'TENANT'; note: string }
const SOURCES: Record<string, string> = { TERRAIN: 'Constat terrain', APPEL: 'Appel ou contact', MISSION: 'Mission terrain', DOCUMENT: 'Document', AUTRE: 'Autre' }
const nombre = new Intl.NumberFormat('fr-FR')
const dateHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'long', timeStyle: 'short' })
const dateCourte = (iso: string | null | undefined) => { if (!iso) return '-'; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) }
const etat = (s: StationDTO) => s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status') ? 'À établir' : STATUS_LABELS[s.status] ?? s.status

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

async function journaux(stations: StationDTO[]): Promise<Map<string, Evenement[] | null>> {
  const resultat = new Map<string, Evenement[] | null>()
  const file = [...stations]
  await Promise.all(Array.from({ length: Math.min(4, file.length) }, async () => {
    for (let s = file.shift(); s; s = file.shift()) {
      try {
        const r = await fetch(`/api/stations/${encodeURIComponent(s.id)}/evenements`, { cache: 'no-store' })
        resultat.set(s.id, r.ok ? (await r.json()).evenements : null)
      } catch { resultat.set(s.id, null) }
    }
  }))
  return resultat
}

/** Intertitre compact (une fiche doit tenir sur une page). */
function titre(pdf: ReportPdf, texte: string) {
  checkPage(pdf, 14)
  const { doc } = pdf
  pdf.cursor.y += 2
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(15, 125, 140)
  doc.text(texte.toUpperCase(), pdf.margin, pdf.cursor.y)
  doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.25)
  doc.line(pdf.margin + doc.getTextWidth(texte.toUpperCase()) + 3, pdf.cursor.y - 1.1, pdf.margin + pdf.contentWidth, pdf.cursor.y - 1.1)
  pdf.cursor.y += 4.5
}

/** Petite grille « libellé / valeur » sur une colonne. */
function grille(pdf: ReportPdf, x: number, y: number, largeur: number, lignes: [string, string][]): number {
  const { doc } = pdf
  for (const [libelle, valeur] of lignes) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(95, 107, 120)
    doc.text(libelle.toUpperCase(), x, y)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(20, 24, 31)
    const texte = doc.splitTextToSize(valeur || '-', largeur) as string[]
    doc.text(texte.slice(0, 3), x, y + 3.8)
    y += 4 + Math.min(3, texte.length) * 3.6 + 2.2
  }
  return y
}

function carteVoisinage(pdf: ReportPdf, s: StationDTO, voisins: { station: StationDTO; km: number }[], formes: Awaited<ReturnType<typeof chargerFormes>>, cadre: Cadre) {
  const { doc } = pdf
  doc.setFillColor(250, 249, 246); doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.25)
  doc.rect(cadre.x, cadre.y, cadre.w, cadre.h, 'FD')
  if (!positionExploitable(s)) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(95, 107, 120)
    doc.text('Position non exploitable : carte indisponible.', cadre.x + cadre.w / 2, cadre.y + cadre.h / 2, { align: 'center' })
    return
  }
  const dLat = 5.6 / 111.195, dLng = dLat / Math.cos(s.lat * Math.PI / 180)
  const e = emprise([[s.lng - dLng, s.lat - dLat], [s.lng + dLng, s.lat + dLat]], 0)
  const proj = projection(e, { x: cadre.x + 2, y: cadre.y + 2, w: cadre.w - 4, h: cadre.h - 4 })
  const cleD = cleDelegStation(s)
  dansLeCadre(pdf, cadre, () => {
    if (formes) for (const f of formes.delegations.values()) if (croise(e, f.polygones) || f.cle === cleD)
      tracer(pdf, proj, f.polygones, f.cle === cleD ? [238, 243, 244] : null, [214, 209, 199], f.cle === cleD ? 0.35 : 0.2)
  })
  const [cx, cy] = proj.point(s.lng, s.lat)
  doc.setLineDashPattern([1, 1], 0); doc.setDrawColor(120, 128, 138); doc.setLineWidth(0.25)
  for (const r of [2, 5]) { doc.circle(cx, cy, r * proj.mmParKm, 'S'); doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(120, 128, 138); doc.text(`${r} km`, cx + r * proj.mmParKm * 0.71 + 0.8, cy - r * proj.mmParKm * 0.71) }
  doc.setLineDashPattern([], 0)
  // Voisins, des plus éloignés aux plus proches pour que les proches restent visibles.
  const groupes = new Map<string, StationDTO[]>()
  for (const { station: v } of voisins) { const k = `${v.lat.toFixed(5)}|${v.lng.toFixed(5)}`; groupes.set(k, [...(groupes.get(k) ?? []), v]) }
  for (const g of groupes.values()) {
    const [x0, y0] = proj.point(g[0].lng, g[0].lat)
    g.forEach((v, i) => { const a = g.length > 1 ? (2 * Math.PI * i) / g.length : 0, r = g.length > 1 ? 2.6 : 0; pastille(pdf, x0 + r * Math.cos(a), y0 + r * Math.sin(a), rgb(couleurEnseigne(v.brandSlug)), 1.5) })
    if (g.length > 1) { doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(60, 66, 74); doc.text(`${g.length} au même point`, x0 + 4, y0 - 3) }
  }
  pastille(pdf, cx, cy, rgb(couleurEnseigne(s.brandSlug)), 2.6, [20, 24, 31])
  boussole(pdf, cadre.x + cadre.w - 5, cadre.y + 5)
  barreEchelle(pdf, proj, cadre.x + 5, cadre.y + cadre.h - 4)
}

function pageStation(pdf: ReportPdf, s: StationDTO, ctx: {
  reseau: StationDTO[]; proximites: Map<string, ProximiteStation>; formes: Awaited<ReturnType<typeof chargerFormes>>
  populations: Record<string, number> | null; trous: Map<string, AnalyseTrous>; journal: Evenement[] | null; logo: PdfImage | null
}) {
  const { doc } = pdf, x = pdf.margin, w = pdf.contentWidth
  let y = pdf.cursor.y
  // Titre
  if (ctx.logo) placerImage(doc, ctx.logo, x, y - 1, 11, 11)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(20, 24, 31)
  doc.text(casseNomStation(s.name), x + 14, y + 4.5)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(95, 107, 120)
  doc.text(`${s.code} · ${s.brandName} · ${nomGouvStation(s) || '-'}${nomDelegStation(s) ? ` · ${nomDelegStation(s)}` : ''}`, x + 14, y + 9.5)
  const libelle = etat(s), lw = doc.getTextWidth(libelle) + 8
  doc.setDrawColor(...rgb(libelle === 'À établir' ? '#5f6b78' : s.status === 'ACTIVE' ? '#0f4e34' : s.status === 'CLOSED' ? '#a62044' : '#9a6408')); doc.setLineWidth(0.4)
  doc.roundedRect(x + w - lw, y, lw, 6, 3, 3, 'S'); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(40, 44, 50)
  doc.text(libelle, x + w - lw / 2, y + 4.1, { align: 'center' })
  y += 16

  // Identité (gauche) et carte (droite)
  const colonne = 80, carte: Cadre = { x: x + colonne + 6, y, w: w - colonne - 6, h: 62 }
  const services = s.services.map(k => SERVICE_LABELS[k] ?? k)
  const yIdentite = grille(pdf, x, y + 3, colonne, [
    ['Adresse', s.address || 'Non renseignée'],
    ['Territoire', `${nomDelegStation(s) || 'Délégation à établir'} · ${nomGouvStation(s) || '-'}`],
    ['Coordonnées', !positionExploitable(s) ? 'Position à compléter' : positionApprochee(s) ? `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)} · position approximative, à relever` : `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`],
    ['Horaires', stationFieldKnown(s, 'open24') ? `${s.open24 ? '24 h/24' : 'Horaires restreints'}${s.open7j ? ' · 7 j/7' : ''}` : 'Non renseignés'],
    ['Services', services.length ? services.join(', ') : stationFieldKnown(s, 'services') ? 'Aucun service déclaré' : 'Non documentés'],
    ['Vérification', s.lastVerified ? `${dateCourte(s.lastVerified)}${s.verifiedBy ? ` · ${s.verifiedBy}` : ''}` : 'Jamais vérifiée'],
  ])
  const voisins = ctx.reseau.filter(v => v.id !== s.id && positionPrecise(v) && positionPrecise(s) && compteDansLeReseau(v.status, stationFieldKnown(v, 'status')))
    .map(v => ({ station: v, km: distanceKm(s.lat, s.lng, v.lat, v.lng) })).filter(v => v.km <= 5.5).sort((a, b) => a.km - b.km)
  carteVoisinage(pdf, s, voisins, ctx.formes, carte)
  pdf.cursor.y = Math.max(yIdentite, carte.y + carte.h) + 4

  // Concurrence
  const p = ctx.proximites.get(s.id)
  titre(pdf, 'Concurrence')
  paragraph(pdf, !p ? 'Position non exploitable : la proximité ne peut pas être calculée.' : `${p.concurrent ? `Concurrent le plus proche : ${p.concurrent.brandName} · ${casseNomStation(p.concurrent.name)}, à ${km(p.concurrent.distanceKm)}.` : 'Aucun concurrent localisé.'} ${nombre.format(p.concurrents2km)} concurrent(s) à 2 km, ${nombre.format(p.concurrents5km)} à 5 km. ${p.memeEnseigneKm !== null ? `Station ${s.brandName} la plus proche : ${km(p.memeEnseigneKm)}.` : `Aucune autre station ${s.brandName} localisée.`}`, { size: 9 })
  if (voisins.length) table(pdf, { head: ['Station à moins de 5 km', 'Enseigne', 'État', 'Distance'], fontSize: 7.5, rowPageBreak: 'avoid',
    colStyles: { 3: { halign: 'right', cellWidth: 20 } },
    body: voisins.filter(v => v.km <= 5).slice(0, 6).map(v => [`${casseNomStation(v.station.name)} · ${v.station.code}`, v.station.brandName, etat(v.station), km(v.km)]) })

  // Territoire
  const cleD = cleDelegStation(s)
  const population = ctx.populations?.[cleD] ?? null
  const ligne = ctx.trous.get(s.brandSlug ?? '')?.lignes.find(l => l.cle === cleD)
  const recensees = ctx.reseau.filter(v => cleDelegStation(v) === cleD && compteDansLeReseau(v.status, stationFieldKnown(v, 'status'))).length
  titre(pdf, 'Territoire')
  paragraph(pdf, `${nomDelegStation(s) || 'Délégation à établir'} (${nomGouvStation(s) || '-'}) : ${population ? `${nombre.format(population)} habitants en 2024, ` : 'population non disponible, '}${nombre.format(recensees)} station(s) recensée(s)${population ? `, soit ${(recensees * 1e5 / population).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} pour 100 000 habitants` : ''}.${ligne ? ` Situation de ${s.brandName} dans la délégation : ${SITUATIONS[ligne.situation].libelle.toLowerCase()} (${ligne.reference} station(s) ${s.brandName} face à ${ligne.concurrents} concurrente(s)).` : ''}`, { size: 9 })

  // Journal
  titre(pdf, 'Journal d’état')
  if (!ctx.journal) paragraph(pdf, 'Journal indisponible pour cette station.', { size: 8.5, muted: true })
  else if (!ctx.journal.length) paragraph(pdf, 'Aucun événement enregistré : l’état n’a jamais été établi dans le journal.', { size: 8.5, muted: true })
  else table(pdf, { head: ['Date', 'État', 'Source', 'Auteur', 'Portée'], fontSize: 7.5, rowPageBreak: 'avoid',
    body: ctx.journal.slice(0, 5).map(e => [dateCourte(e.occurredOn), e.status === 'BRAND_CHANGE' ? `Reprise par ${e.newBrand ?? 'une autre enseigne'}` : STATUS_LABELS[e.status] ?? e.status, SOURCES[e.source] ?? e.source, e.actorName, e.portee === 'SOCLE' ? 'Référentiel commun' : 'Espace de l’enseigne']) })

  // Source
  checkPage(pdf, 18)
  titre(pdf, 'Source et qualité')
  const src = s.source
  paragraph(pdf, src ? `${src.provider}${src.file ? ` · ${src.file}` : ''}${src.row ? `, ligne ${src.row}` : ''}${src.deliveryDate ? ` · livré le ${dateCourte(src.deliveryDate)}` : ''}. ${src.fieldVerified ? 'Vérifiée sur le terrain.' : 'Vérification terrain à compléter.'}${src.unknownFields?.length ? ` Champs non renseignés dans la source : ${src.unknownFields.join(', ')}.` : ''}` : 'Source non documentée.', { size: 8, muted: true })
}

export async function telechargerFichesStations(o: OptionsFiches) {
  if (!o.stations.length) throw new Error('Aucune station sélectionnée.')
  const marques = [...new Set(o.stations.map(s => s.brandSlug ?? ''))]
  const [formes, logoBlackBaril, logoEspace, populations, journal, logos] = await Promise.all([
    chargerFormes(), chargerImagePdf('/images/black-baril-mark.svg'), chargerImagePdf(brandLogoSource(o.espace.slug)),
    fetch('/api/geography/population', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => j?.populations ?? null).catch(() => null),
    journaux(o.stations),
    Promise.all(marques.map(async m => [m, await chargerImagePdf(brandLogoSource(m))] as const)).then(l => new Map(l)),
  ])
  const enService = o.reseau.filter(s => compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const trous = new Map(marques.map(m => [m, analyserTrous(enService, m, o.reseau.filter(s => s.brandSlug === m))] as const))
  const proximites = calculerProximites(o.reseau)
  const genereLe = dateHeure.format(new Date())
  const unique = o.stations.length === 1
  const pdf = createReportPdf({
    title: unique ? `Fiche station · ${casseNomStation(o.stations[0].name)}` : `Fiches stations · ${o.stations.length} stations`,
    subtitle: unique ? `${o.stations[0].code} · ${o.stations[0].brandName}` : `${o.stations.length} stations · une page par station`,
    brandColor: '#0f7d8c',
    logoGauche: logoBlackBaril,
    logoDroite: { image: logoEspace, libelle: o.espace.nom },
    piedDePage: `Généré par BLACK BARIL pour ${o.espace.nom} · ${o.auteur} · ${genereLe}`,
    filigrane: [`${o.espace.nom} · Diffusion restreinte`, `${o.auteur} · ${genereLe}`],
    metaLines: [`Généré par ${o.auteur} le ${genereLe}`],
  })
  o.stations.forEach((s, i) => {
    if (i > 0) { pdf.doc.addPage(); pdf.cursor.y = 20 }
    pageStation(pdf, s, { reseau: o.reseau, proximites, formes, populations, trous, journal: journal.get(s.id) ?? null, logo: logos.get(s.brandSlug ?? '') ?? null })
  })
  const base = unique ? `black-baril-fiche-${o.stations[0].code}` : `black-baril-fiches-${o.stations.length}-stations`
  return finish(pdf, `${base.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.pdf`)
}
