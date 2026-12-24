'use client'
/**
 * Rapport de réseau en PDF (13 déc. 2026) — depuis Mes stations, sur la vue filtrée.
 *
 * Synthèse, carte, répartition par gouvernorat, pression concurrentielle,
 * trous du réseau, établissement des états, qualité des données et annexe.
 * Mêmes calculs que les écrans ; même habillage que les autres rapports.
 */
import { createReportPdf, finish, kpiGrid, paragraph, sectionTitle, table, checkPage, chargerImagePdf } from './report-pdf'
import { chargerFormes, projection, emprise, tracer, pastille, boussole, barreEchelle, dansLeCadre, rgb, km, type Cadre } from './trous-reseau-pdf'
import { calculerProximites, positionExploitable } from './proximite-stations'
import { analyserTrous, SITUATIONS } from './trous-reseau'
import { compteDansLeReseau } from './statut-station'
import { stationFieldKnown } from './station-source'
import { codeGouvStation, nomDelegStation, nomGouvStation } from './territoire/station'
import { casseNomStation } from './libelles-station'
import { STATUS_LABELS, type StationDTO } from './types'
import { brandLogoSource } from '@/components/shell/brand-logo'

const nb = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
const pct = (a: number, b: number) => b ? `${nb(a * 100 / b)} %` : '-'
const dateHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'long', timeStyle: 'short' })
const aEtablir = (s: StationDTO) => s.status === 'UNKNOWN' || !stationFieldKnown(s, 'status')
const etat = (s: StationDTO) => aEtablir(s) ? 'À établir' : STATUS_LABELS[s.status] ?? s.status
const COULEUR_ETAT: Record<string, string> = { 'À établir': '#8a939f', ACTIVE: '#1d7a52', CLOSED: '#a62044', RENOVATION: '#9a6408', BRAND_CHANGE: '#4b3bd4', PROJECT: '#2a62c0' }
const mediane = (v: number[]) => { if (!v.length) return null; const t = [...v].sort((a, b) => a - b), m = Math.floor(t.length / 2); return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2 }

export type OptionsRapportReseau = {
  stations: StationDTO[]
  reseau: StationDTO[]
  /** Enseigne de référence pour les trous du réseau (celle de l'espace). */
  ancre: { slug: string; nom: string }
  perimetre: string
  auteur: string
}

export async function telechargerRapportReseau(o: OptionsRapportReseau) {
  if (!o.stations.length) throw new Error('Aucune station dans la vue filtrée.')
  const [formes, logoBB, logoEspace, populations] = await Promise.all([
    chargerFormes(), chargerImagePdf('/images/black-baril-mark.svg'), chargerImagePdf(brandLogoSource(o.ancre.slug)),
    fetch('/api/geography/population', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => (j?.populations ?? null) as Record<string, number> | null).catch(() => null),
  ])
  const genereLe = dateHeure.format(new Date())
  const prox = calculerProximites(o.reseau)
  const S = o.stations, n = S.length
  const pdf = createReportPdf({
    title: `Rapport de réseau · ${o.ancre.nom}`, subtitle: o.perimetre,
    logoGauche: logoBB, logoDroite: { image: logoEspace, libelle: o.ancre.nom },
    piedDePage: `Généré par BLACK BARIL pour ${o.ancre.nom} · ${o.auteur} · ${genereLe}`,
    filigrane: [`${o.ancre.nom} · Diffusion restreinte`, `${o.auteur} · ${genereLe}`],
    metaLines: [`Généré par ${o.auteur} le ${genereLe}`, `${nb(n)} station(s) dans la vue filtrée`],
  })

  // 1. Synthèse
  const etablies = S.filter(s => !aEtablir(s)).length
  const verifiees = S.filter(s => s.lastVerified).length
  const situees = S.filter(positionExploitable)
  const distances = situees.flatMap(s => prox.get(s.id)?.concurrent ? [prox.get(s.id)!.concurrent!.distanceKm] : [])
  const med = mediane(distances)
  const sousPression = situees.filter(s => (prox.get(s.id)?.concurrent?.distanceKm ?? 99) < 1).length
  sectionTitle(pdf, 'Synthèse')
  kpiGrid(pdf, [
    { label: 'Stations analysées', value: nb(n), sub: `${nb(new Set(S.map(codeGouvStation)).size)} gouvernorat(s) · ${nb(new Set(S.map(s => s.brandSlug)).size)} enseigne(s)` },
    { label: 'États établis', value: pct(etablies, n), sub: `${nb(etablies)} établis · ${nb(n - etablies)} à établir` },
    { label: 'Concurrent le plus proche · médiane', value: med === null ? '-' : km(med), sub: `${nb(sousPression)} station(s) avec un concurrent à moins de 1 km` },
    { label: 'Vérifiées sur le terrain', value: pct(verifiees, n), sub: `${nb(verifiees)} sur ${nb(n)}` },
  ])
  const constats: string[] = []
  if (n - etablies > n / 2) constats.push(`L’état de ${nb(n - etablies)} station(s) sur ${nb(n)} n’est pas établi : les calculs les comptent comme présentes. Le journal d’état est la priorité de fiabilisation.`)
  if (sousPression) constats.push(`${nb(sousPression)} station(s) ont un concurrent à moins de 1 km (${pct(sousPression, situees.length)} des stations localisées).`)
  if (verifiees < n / 2) constats.push(`${pct(n - verifiees, n)} des stations n’ont jamais été vérifiées sur le terrain : les conclusions restent à confirmer par des missions.`)
  for (const c of constats) paragraph(pdf, c, { size: 9.5 })

  // 2. Carte
  checkPage(pdf, 120)
  sectionTitle(pdf, 'Carte de la vue filtrée · couleur = état')
  if (situees.length) {
    const cadre: Cadre = { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h: Math.min(150, pdf.doc.internal.pageSize.getHeight() - pdf.cursor.y - 32) }
    const { doc } = pdf
    doc.setFillColor(250, 249, 246); doc.setDrawColor(213, 208, 197); doc.setLineWidth(0.25); doc.rect(cadre.x, cadre.y, cadre.w, cadre.h, 'FD')
    const e = emprise(situees.map(s => [s.lng, s.lat] as [number, number]), 0.08)
    const proj = projection(e, { x: cadre.x + 3, y: cadre.y + 3, w: cadre.w - 6, h: cadre.h - 6 })
    if (formes) dansLeCadre(pdf, cadre, () => { for (const g of formes.gouvernorats) tracer(pdf, proj, g, null, [150, 156, 164], 0.25) })
    for (const s of situees) { const [x, y] = proj.point(s.lng, s.lat); pastille(pdf, x, y, rgb(COULEUR_ETAT[aEtablir(s) ? 'À établir' : s.status] ?? '#8a939f'), n > 300 ? 0.9 : 1.4) }
    boussole(pdf, cadre.x + cadre.w - 6, cadre.y + 5); barreEchelle(pdf, proj, cadre.x + 6, cadre.y + cadre.h - 5)
    pdf.cursor.y = cadre.y + cadre.h + 5
    const presents = [...new Set(S.map(etat))]
    paragraph(pdf, `Légende : ${presents.map(e => `${e} (${nb(S.filter(s => etat(s) === e).length)})`).join(' · ')}.${situees.length < n ? ` ${nb(n - situees.length)} station(s) sans position exploitable ne figurent pas sur la carte.` : ''}`, { size: 8, muted: true })
  }

  // 3. Gouvernorats
  pdf.doc.addPage(); pdf.cursor.y = 20
  sectionTitle(pdf, 'Répartition par gouvernorat')
  const parGouv = new Map<string, StationDTO[]>()
  for (const s of S) { const k = codeGouvStation(s) ?? 'Non renseigné'; parGouv.set(k, [...(parGouv.get(k) ?? []), s]) }
  const popGouv = (code: string) => populations?.[code] ?? null
  table(pdf, { head: ['Gouvernorat', 'Stations', 'À établir', 'Ouvertes', 'Fermées', 'Concurrents à 2 km (moy.)', 'Population 2024', 'Stations / 100 000 hab.'], fontSize: 7.8, rowPageBreak: 'avoid',
    colStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
    body: [...parGouv.entries()].sort((a, b) => b[1].length - a[1].length).map(([g, l]) => {
      const c2 = l.flatMap(s => prox.get(s.id) ? [prox.get(s.id)!.concurrents2km] : []), pop = popGouv(g)
      return [nomGouvStation(l[0]) || 'Non renseigné', l.length, l.filter(aEtablir).length, l.filter(s => !aEtablir(s) && s.status === 'ACTIVE').length, l.filter(s => !aEtablir(s) && s.status === 'CLOSED').length,
        c2.length ? nb(c2.reduce((t, v) => t + v, 0) / c2.length, 1) : '-', pop ? nb(pop) : '-', pop ? nb(l.length * 1e5 / pop, 1) : '-']
    }) })
  paragraph(pdf, 'Stations / 100 000 hab. : stations de la vue filtrée rapportées à la population 2024 du gouvernorat (référentiel administratif).', { size: 7.5, muted: true })

  // 4. Pression concurrentielle
  sectionTitle(pdf, 'Stations les plus exposées à la concurrence')
  const exposees = situees.filter(s => prox.get(s.id)).sort((a, b) => prox.get(b.id)!.concurrents2km - prox.get(a.id)!.concurrents2km || (prox.get(a.id)!.concurrent?.distanceKm ?? 99) - (prox.get(b.id)!.concurrent?.distanceKm ?? 99)).slice(0, 12)
  table(pdf, { head: ['Station', 'Territoire', 'Concurrent le plus proche', 'Distance', 'À 2 km', 'À 5 km'], fontSize: 7.8, rowPageBreak: 'avoid',
    colStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    body: exposees.map(s => { const p = prox.get(s.id)!; return [`${casseNomStation(s.name)} · ${s.code}`, `${nomDelegStation(s) || '-'} · ${nomGouvStation(s)}`, p.concurrent?.brandName ?? '-', p.concurrent ? km(p.concurrent.distanceKm) : '-', p.concurrents2km, p.concurrents5km] }) })

  // 5. Trous du réseau (périmètre territorial de la vue)
  const gouvs = new Set(S.map(codeGouvStation))
  const perimetreReseau = o.reseau.filter(s => gouvs.has(codeGouvStation(s)) && compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const trous = analyserTrous(perimetreReseau, o.ancre.slug, o.reseau.filter(s => s.brandSlug === o.ancre.slug))
  checkPage(pdf, 60)
  sectionTitle(pdf, `Trous du réseau ${o.ancre.nom} · gouvernorats de la vue`)
  if (trous.ancreARelever) paragraph(pdf, `Les positions de ${o.ancre.nom} sont à relever : ses trous du réseau ne peuvent pas encore être lus.`, { size: 9, bold: true })
  else paragraph(pdf, `${(Object.keys(SITUATIONS) as (keyof typeof SITUATIONS)[]).map(k => `${SITUATIONS[k].libelle} : ${nb(trous.totaux[k])}`).join(' · ')} délégation(s).${trous.horsCalcul ? ` ${nb(trous.horsCalcul)} station(s) Staroil hors calcul, position à relever.` : ''}`, { size: 9, bold: true })
  const absentes = trous.lignes.filter(l => l.situation === 'ABSENTE').slice(0, 10)
  if (absentes.length) table(pdf, { head: ['Délégation', 'Gouvernorat', 'Concurrents', `${o.ancre.nom} la plus proche`], fontSize: 7.8, rowPageBreak: 'avoid', colStyles: { 2: { halign: 'right' } },
    body: absentes.map(l => [l.delegation, l.gouvernorat, l.concurrents, l.plusProche ? `${km(l.plusProche.distanceKm)} · ${l.plusProche.nom}` : '-']) })
  else paragraph(pdf, `${o.ancre.nom} n’est absente d’aucune délégation où la concurrence est présente dans ce périmètre.`, { size: 9 })

  // 6. Qualité des données
  checkPage(pdf, 50)
  sectionTitle(pdf, 'Qualité des données')
  const champ = (f: Parameters<typeof stationFieldKnown>[1], libelle: string) => [libelle, pct(S.filter(s => stationFieldKnown(s, f)).length, n)]
  table(pdf, { head: ['Information', 'Renseignée pour'], fontSize: 8, colStyles: { 1: { halign: 'right', cellWidth: 40 } },
    body: [champ('status', 'État'), champ('services', 'Services'), champ('open24', 'Horaires'), champ('traffic', 'Trafic captif'), ['Position exploitable', pct(situees.length, n)], ['Vérification terrain', pct(verifiees, n)]] })

  // 7. Annexe
  pdf.doc.addPage(); pdf.cursor.y = 20
  sectionTitle(pdf, `Annexe · liste des ${nb(n)} station(s)`)
  table(pdf, { head: ['Code', 'Station', 'Enseigne', 'Délégation · gouvernorat', 'État', 'Concurrent', 'Dist.'], fontSize: 7, rowPageBreak: 'avoid', colStyles: { 6: { halign: 'right' } },
    body: [...S].sort((a, b) => nomGouvStation(a).localeCompare(nomGouvStation(b), 'fr') || nomDelegStation(a).localeCompare(nomDelegStation(b), 'fr')).map(s => { const p = prox.get(s.id); return [s.code, casseNomStation(s.name), s.brandName, `${nomDelegStation(s) || '-'} · ${nomGouvStation(s)}`, etat(s), p?.concurrent?.brandName ?? '-', p?.concurrent ? km(p.concurrent.distanceKm) : '-'] }) })
  paragraph(pdf, 'Distances à vol d’oiseau sur tout le référentiel accessible. Les stations à l’état non établi sont comptées comme présentes. Nombres de stations, jamais de volumes de vente.', { size: 7.5, muted: true })

  return finish(pdf, `black-baril-rapport-reseau-${o.ancre.slug}-${new Date().toISOString().slice(0, 10)}.pdf`)
}
