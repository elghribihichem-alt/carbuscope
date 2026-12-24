'use client'
import { createReportPdf, sectionTitle, paragraph, table, finish, kpiGrid } from '@/lib/report-pdf'
import { STATUS_LABELS, PRODUCT_LABELS, type ShadowWorkspace } from './contracts'
import {
  POINT_STATE_LABELS, POINTS_REPORT_AUTHORIZATION, POINTS_REPORT_METHOD, POINTS_REPORT_TITLE,
  reportObservationDate, shadowReportPeriod, type ShadowPointsFilters, type ShadowPointsReport,
} from './points-report'

export async function downloadShadowRegisterPdf(brandSlug: string) {
  const response = await fetch(`/api/shadow/v2/export?brand=${encodeURIComponent(brandSlug)}`)
  const data = await response.json() as { error?: string; generatedAt: string; workspace: ShadowWorkspace }
  if (!response.ok) throw new Error(data.error ?? 'Export non autorisé.')
  const { workspace } = data
  const generatedAt = new Date(data.generatedAt)
  const pdf = createReportPdf({ title: 'Shadow Market — État actuel du recensement', subtitle: workspace.tenantName, brandColor: '#123B53', metaLines: [`Généré le ${generatedAt.toLocaleString('fr-FR')}`, `${workspace.sites.length} points · ${workspace.observations.length} observations`] })
  paragraph(pdf, 'État du recensement à la date de génération. Chaque observation conserve son statut de contrôle et sa source.')
  sectionTitle(pdf, 'Points recensés')
  table(pdf, { head: ['Code', 'Point', 'Territoire', 'Coordonnées'], body: workspace.sites.map(site => [site.code, site.label, site.location.governorates.map(area => area.name).join(' / '), `${site.lat.toFixed(6)}, ${site.lng.toFixed(6)}`]), fontSize: 7 })
  const sites = new Map(workspace.sites.map(site => [site.id, site]))
  for (const observation of workspace.observations) {
    sectionTitle(pdf, `${sites.get(observation.siteId)?.label ?? observation.siteId} — ${STATUS_LABELS[observation.status]}`)
    paragraph(pdf, `Observation du ${new Date(observation.values.observedAt).toLocaleString('fr-FR')} · Auteur ${observation.authorName} · Source ${observation.values.sourceReference}`)
    if (observation.values.notes) paragraph(pdf, observation.values.notes)
    if (observation.values.products.length) table(pdf, { head: ['Produit', 'Prix · millimes/L', 'Volume · L/j', 'Méthode'], body: observation.values.products.map(product => [PRODUCT_LABELS[product.product], product.priceMillimes ?? 'Non renseigné', product.volumeMin === null ? 'Non renseigné' : `${product.volumeMin} à ${product.volumeMax}`, product.method === 'UNKNOWN' ? 'Non renseignée' : product.method === 'ESTIMATED' ? 'Estimation' : 'Observation']), fontSize: 8 })
  }
  return finish(pdf, `black-baril-shadow-recensement-${data.generatedAt.slice(0, 10)}.pdf`)
}

export async function downloadShadowPointsPdf(lens: string, filters: ShadowPointsFilters, signal?: AbortSignal) {
  const query = new URLSearchParams(lens)
  query.set('view', 'points')
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value)
  const response = await fetch(`/api/shadow/v2/export?${query}`, { signal })
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(data?.error ?? 'Export impossible.')
  }
  const { report, generatedAt } = await response.json() as { report: ShadowPointsReport; generatedAt: string }
  if (signal?.aborted) return
  const pdf = createReportPdf({
    title: POINTS_REPORT_TITLE,
    subtitle: `${report.tenantName} · Shadow Market`,
    metaLines: [report.governorateLabel, shadowReportPeriod(report.filters)],
  })
  kpiGrid(pdf, [
    { label: 'Points dans le rapport', value: String(report.rows.length) },
    { label: 'Activité observée et validée', value: String(report.counts.active) },
    { label: 'À vérifier ou à confirmer', value: String(report.counts.followUp) },
    { label: 'Cessations et points non retrouvés', value: String(report.counts.inactive) },
  ])
  paragraph(pdf, `${POINTS_REPORT_METHOD} ${POINTS_REPORT_AUTHORIZATION}`, { size: 8, muted: true })
  if (report.rows.length) {
    table(pdf, {
      head: ['Point', 'Localisation', 'Résultat', 'Constat retenu et source', 'Produits', 'Suivi'],
      rowPageBreak: 'avoid',
      colStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 35 }, 2: { cellWidth: 28 }, 3: { cellWidth: 46 }, 4: { cellWidth: 22 }, 5: { cellWidth: 25 } },
      body: report.rows.map(row => [
        `${row.code}\n${row.label}`,
        [row.territory, row.address, row.coordinates].filter(Boolean).join('\n'),
        POINT_STATE_LABELS[row.state],
        `${reportObservationDate(row.observation.observedAt)}\n${STATUS_LABELS[row.observation.status]}\n${row.source}`,
        row.products.map(product => PRODUCT_LABELS[product]).join(', ') || 'Non renseignés',
        row.followUp ? `${STATUS_LABELS[row.followUp.status]}\n${reportObservationDate(row.followUp.observedAt)}` : '-',
      ]),
    })
  } else {
    paragraph(pdf, 'Aucun point avec un constat validé ou un signalement en cours de contrôle pour ces filtres.')
  }
  return finish(pdf, `black-baril-shadow-points-${generatedAt.slice(0, 10)}.pdf`)
}
