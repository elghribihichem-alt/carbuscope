"use client"

import { useEffect, useState } from "react"
import { CalendarClock, FileText, History, RefreshCw } from "lucide-react"
import { ModuleHeader } from "@/components/shell/module-page"
import { ModuleTabs } from "@/components/shell/module-tabs"
import { KpiCard } from "@/components/shell/kpi-card"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import type { inspectReportProgramming } from "@/lib/tenant/report-monitoring"

type Snapshot = Awaited<ReturnType<typeof inspectReportProgramming>>
type Plan = Snapshot["plans"][number]
type Run = Snapshot["runs"][number]
type View = "plans" | "runs"
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })
const modeLabels = { capture: "Recette planifiée", test: "Test manuel", live: "Envoi réel" }
const states: Record<Run["state"], string> = {
  WAITING: "En attente", RUNNING: "En cours", RETRY: "Reprise programmée", MODE_UNAVAILABLE: "Mode indisponible",
  FAILED: "Échec", PARTIAL: "Résultat partiel", ACCEPTED: "Accepté par le prestataire",
  CAPTURED: "Capturé en recette", SKIPPED: "Écarté", UNCONFIRMED: "Résultat non confirmé",
}
const counters: Record<keyof Run["counts"], string> = {
  PENDING: "en attente", SENDING: "en cours", CAPTURED: "capturé(s)", ACCEPTED: "accepté(s)",
  FAILED: "en échec", SKIPPED: "écarté(s)",
}
const week = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
const url = "/api/super/reports/programming"

const plans: DataViewColumn<Plan>[] = [
  { key: "name", header: "Programmation", sortValue: row => row.name, render: row => <span className="font-semibold">{row.name}</span> },
  { key: "timing", header: "Fréquence · Tunis", render: row => row.timing.frequency === "WEEKLY"
    ? `Chaque ${week[row.timing.day] ?? "semaine"} à ${row.timing.time}` : `Jour ${row.timing.day} du mois · ${row.timing.time}` },
  { key: "recipients", header: "Destinataires", sortValue: row => row.recipients, render: row => row.recipients },
  { key: "nextAt", header: "Prochaine échéance", sortValue: row => row.nextAt ?? "", render: row => row.nextAt ? date.format(new Date(row.nextAt)) : "—" },
  { key: "state", header: "État", render: row => <div className="flex flex-wrap gap-1">
    <Badge variant="outline">{row.activeMode ? modeLabels[row.activeMode] : "Inactive"}</Badge>
    {row.modeUnavailable && <Badge variant="destructive">Mode indisponible</Badge>}
    {row.due && <Badge variant="secondary">Échéance atteinte</Badge>}
  </div> },
]
const runs: DataViewColumn<Run>[] = [
  { key: "name", header: "Exécution", sortValue: row => row.name, render: row => <div className="space-y-1">
    <p className="font-semibold">{row.name}</p><Badge variant="outline">{modeLabels[row.mode]}</Badge>
  </div> },
  { key: "date", header: "Échéance · Tunis", sortValue: row => row.dueAt, render: row => date.format(new Date(row.dueAt)) },
  { key: "state", header: "Résultat", render: row => <div className="space-y-1">
    <Badge variant={["FAILED", "MODE_UNAVAILABLE", "PARTIAL"].includes(row.state) ? "destructive" : "outline"}>{states[row.state]}</Badge>
    {row.retryAt && <p className="text-xs text-muted-foreground">Reprise à partir du {date.format(new Date(row.retryAt))}</p>}
    {row.errors.map(error => <p key={error} className="text-xs text-muted-foreground">{error}</p>)}
  </div> },
  { key: "deliveries", header: "Suivi des destinataires", render: row => <div className="text-sm">
    <p>{Object.entries(row.counts).filter(([, count]) => count).map(([state, count]) => `${count} ${counters[state as keyof Run["counts"]]}`).join(" · ") || "Aucun résultat par destinataire"}</p>
    <p className="text-xs text-muted-foreground">{row.reportRecorded ? "Rapport enregistré" : "Rapport indisponible"} · Génération {row.generationAttempts} tentative(s) · Envoi {row.attempts} tentative(s)</p>
  </div> },
]

export function SaReportMonitoring() {
  const [tenants, setTenants] = useState<{ id: string; name: string }[] | null>(null)
  const [configured, setConfigured] = useState<Snapshot["configured"]>(null)
  const [tenantId, setTenantId] = useState("")
  const [view, setView] = useState<View>("plans")
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<{ view: View; value: Snapshot } | null>(null)
  const [settled, setSettled] = useState("")
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const key = `${tenantId}:${view}:${page}:${reload}`
  const loading = Boolean(tenantId || !tenants) && settled !== key
  const error = failure?.key === key ? failure.message : ""

  useEffect(() => {
    if (!tenantId && tenants) return
    const controller = new AbortController()
    const params = new URLSearchParams({ tenantId, view, page: String(page) })
    void fetch(tenantId ? url + "?" + params : url, { signal: controller.signal }).then(async response => {
      const payload = await response.json()
      if (!response.ok) throw Error(payload.error || "Suivi des rapports indisponible.")
      if (controller.signal.aborted) return
      setFailure(null)
      setConfigured(payload.configured)
      if (!tenantId) setTenants(payload.tenants)
      else if (page > payload.pageCount) setPage(payload.pageCount)
      else setData({ view, value: payload })
    }).catch(error => { if (!controller.signal.aborted) setFailure({ key, message: error.message || "Suivi des rapports indisponible." }) })
      .finally(() => { if (!controller.signal.aborted) setSettled(key) })
    return () => controller.abort()
  }, [tenants, tenantId, view, page, key])

  const snapshot = data?.value.tenant.id === tenantId ? data.value : null
  return <section className="space-y-4" aria-labelledby="sa-reports-title">
    <ModuleHeader title="Rapports programmés" id="sa-reports-title" icon={CalendarClock}
      description="Consultez les échéances et les résultats enregistrés par le planificateur, par enseigne."
      actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => {
        if (!tenantId && tenants) setTenants(null)
        setReload(value => value + 1)
      }}><RefreshCw className="h-4 w-4" aria-hidden /> Actualiser</Button>} />
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="sa-reports-tenant">Enseigne</Label>
      <select id="sa-reports-tenant" className="h-9 rounded-md border bg-background px-2" value={tenantId} disabled={!tenants}
        onChange={event => { setTenantId(event.target.value); setData(null); setPage(1); setReload(value => value + 1) }}>
        <option value="">Sélectionner une enseigne</option>
        {tenants?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
      {tenants && <Badge variant="outline">Transport · {configured ? modeLabels[configured] : "Indisponible"}</Badge>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading && <p role="status" className="text-sm text-muted-foreground">Chargement des programmations…</p>}
    {snapshot && !error && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Programmations actives" value={snapshot.stats.enabled} />
        <KpiCard label="Échéances atteintes" value={snapshot.stats.due} />
        <KpiCard label="Exécutions enregistrées" value={snapshot.stats.runs} />
      </div>
      <ModuleTabs value={view} label="Suivi des rapports programmés" onChange={value => { setView(value as View); setPage(1); setReload(count => count + 1) }}
        items={[{ id: "plans", label: "Programmations", icon: FileText }, { id: "runs", label: "Exécutions et envois", icon: History }]}>
        {data?.view === view && !loading && <>
          {view === "plans" ? <DataViews rows={snapshot.plans} columns={plans} rowKey={row => row.id} viewKey="sa-report-plans"
            emptyMessage="Aucune programmation dans cette enseigne." />
            : <>
              <p className="mb-3 text-xs text-muted-foreground">L’acceptation par le prestataire ne confirme pas la remise au destinataire.</p>
              <DataViews rows={snapshot.runs} columns={runs} rowKey={row => row.id} viewKey="sa-report-runs"
                emptyMessage="Aucune exécution enregistrée pour cette enseigne." />
            </>}
          {!!snapshot.unreadable && <p className="mt-2 text-xs text-muted-foreground">{snapshot.unreadable} entrée(s) incomplète(s) sur cette page.</p>}
          {snapshot.pageCount > 1 && <div className="mt-3 flex items-center justify-end gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédente</Button>
            <span className="text-xs text-muted-foreground">Page {page} sur {snapshot.pageCount}</span>
            <Button size="sm" variant="outline" disabled={page >= snapshot.pageCount} onClick={() => setPage(page + 1)}>Suivante</Button>
          </div>}
        </>}
      </ModuleTabs>
    </>}
  </section>
}
