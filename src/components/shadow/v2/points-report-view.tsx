'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PRODUCT_LABELS, STATUS_LABELS, type ShadowWorkspace } from '@/lib/shadow-v2/contracts'
import {
  buildShadowPointsReport, DEFAULT_POINTS_FILTERS, POINT_STATE_LABELS, POINTS_REPORT_AUTHORIZATION,
  POINTS_REPORT_METHOD, POINTS_REPORT_TITLE, reportObservationDate, shadowPointsFilters,
} from '@/lib/shadow-v2/points-report'

export function ShadowPointsReportView({ workspace, governorates, lens }: {
  workspace: ShadowWorkspace
  governorates: [string, string][]
  lens: string
}) {
  const [filters, setFilters] = useState(DEFAULT_POINTS_FILTERS)
  const [exporting, setExporting] = useState(false)
  const exportRequest = useRef<AbortController | null>(null)
  useEffect(() => () => exportRequest.current?.abort(), [])
  const validation = useMemo(() => shadowPointsFilters.safeParse(filters), [filters])
  const report = useMemo(() => validation.success ? buildShadowPointsReport(workspace, validation.data) : null, [workspace, validation])

  async function exportPdf() {
    if (!report || exportRequest.current) return
    const controller = new AbortController()
    exportRequest.current = controller
    setExporting(true)
    try {
      const { downloadShadowPointsPdf } = await import('@/lib/shadow-v2/report-pdf')
      if (!controller.signal.aborted) await downloadShadowPointsPdf(lens, report.filters, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : 'Export impossible.')
    } finally {
      exportRequest.current = null
      if (!controller.signal.aborted) setExporting(false)
    }
  }

  return <section className="min-w-0 space-y-4" aria-labelledby="shadow-points-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="shadow-points-title" className="text-lg font-semibold">{POINTS_REPORT_TITLE}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{POINTS_REPORT_AUTHORIZATION}</p>
      </div>
      {workspace.permissions.export && <Button variant="outline" onClick={() => void exportPdf()} disabled={!report || exporting}>
        <Download className="h-4 w-4" aria-hidden />{exporting ? 'Export en cours…' : 'Exporter le rapport PDF'}
      </Button>}
    </div>

    <fieldset className="flex flex-wrap items-end gap-3" disabled={exporting}>
      <legend className="sr-only">Filtres du rapport</legend>
      <label className="grid gap-1 text-xs text-muted-foreground">Gouvernorat
        <select className="h-9 rounded-md border bg-background px-2 text-sm text-foreground" value={filters.governorate}
          onChange={event => setFilters({ ...filters, governorate: event.target.value })}>
          <option value="ALL">Tous les gouvernorats</option>
          {governorates.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Relevés du
        <Input type="date" value={filters.from} max={filters.to || undefined} onChange={event => setFilters({ ...filters, from: event.target.value })} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Relevés au
        <Input type="date" value={filters.to} min={filters.from || undefined} onChange={event => setFilters({ ...filters, to: event.target.value })} />
      </label>
      <Button variant="ghost" onClick={() => setFilters(DEFAULT_POINTS_FILTERS)}>Réinitialiser</Button>
    </fieldset>

    {!report ? <p role="alert" className="text-sm text-destructive">Vérifiez les dates saisies. Le début doit précéder ou égaler la fin.</p> : <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Totaux du rapport">
        {[
          ['Points dans le rapport', report.rows.length], ['Activité observée et validée', report.counts.active],
          ['À vérifier ou à confirmer', report.counts.followUp], ['Cessations et points non retrouvés', report.counts.inactive],
        ].map(([label, count]) => <div key={label} className="rounded-xl border bg-background p-4">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
        </div>)}
      </dl>
      <p className="text-xs text-muted-foreground">{POINTS_REPORT_METHOD}</p>
      {report.rows.length === 0 ? <p role="status" className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        Aucun point avec un constat validé ou un signalement en cours de contrôle pour ces filtres.
      </p> : <div className="overflow-x-auto rounded-xl border" tabIndex={0} role="region" aria-label="Points de vente du rapport">
        <table className="w-full min-w-[48rem] text-left text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>{['Point', 'Localisation', 'Résultat', 'Dernier constat retenu', 'Produits relevés', 'Suivi'].map(label => <th scope="col" key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {report.rows.map(row => <tr key={row.id} className="align-top">
              <th scope="row" className="min-w-32 break-words px-3 py-3 font-medium">{row.label}<span className="mt-1 block text-xs text-muted-foreground">{row.code}</span></th>
              <td className="min-w-36 break-words px-3 py-3">{row.territory}{row.address && <span className="block text-xs text-muted-foreground">{row.address}</span>}<span className="block whitespace-nowrap text-xs text-muted-foreground">{row.coordinates}</span></td>
              <td className="px-3 py-3 font-medium">{POINT_STATE_LABELS[row.state]}</td>
              <td className="min-w-44 max-w-xs whitespace-normal break-words px-3 py-3">{reportObservationDate(row.observation.observedAt)} · {STATUS_LABELS[row.observation.status]}<span className="mt-1 block text-xs text-muted-foreground">{row.source}</span></td>
              <td className="px-3 py-3">{row.products.map(product => PRODUCT_LABELS[product]).join(', ') || 'Non renseignés'}</td>
              <td className="px-3 py-3">{row.followUp ? <>{STATUS_LABELS[row.followUp.status]}<span className="block whitespace-nowrap text-xs text-muted-foreground">{reportObservationDate(row.followUp.observedAt)}</span></> : '—'}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </>}
  </section>
}
