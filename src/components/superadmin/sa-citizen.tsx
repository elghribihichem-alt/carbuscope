"use client"

import { useEffect, useState } from "react"
import { Check, Inbox, RefreshCw, Smartphone, X } from "lucide-react"
import { toast } from "sonner"
import { ModuleTabs } from "@/components/shell/module-tabs"
import { SaCitizenGovernance } from "./sa-citizen-governance"
import { ModuleHeader } from "@/components/shell/module-page"
import { KpiCard } from "@/components/shell/kpi-card"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { CONTRIBUTION_TYPE_LABELS } from "@/lib/types"
import { useAppStore } from "@/store/app-store"

const labels = { PENDING: "En attente", VALIDATED: "Examinés", REJECTED: "Écartés" }
type Status = keyof typeof labels
type Row = {
  id: string; stationCode: string | null; stationLabel: string; brandSlug: string; brandName: string
  type: string; comment: string; status: Status; createdAt: string; updatedAt: string | null
}
type Data = { rows: Row[]; counts: Record<Status, number>; brands: { slug: string; name: string }[]; pageCount: number }
type Decision = { action: "VALIDATE" | "REJECT"; row: Row }
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })
const statuses = Object.keys(labels) as Status[]

export function SaCitizen() {
  const [tab, setTab] = useState("signals")
  return <section className="space-y-4" aria-labelledby="sa-citizen-title">
    <ModuleHeader id="sa-citizen-title" title="Application automobiliste" icon={Smartphone}
      description="Modération des contributions et des profils citoyens." />
    <ModuleTabs value={tab} onChange={setTab} label="Modération automobiliste" items={[
      { id: "signals", label: "Signalements" }, { id: "reviews", label: "Avis citoyens" }, { id: "profiles", label: "Profils citoyens" },
    ]}>
      {tab === "signals" ? <SaCitizenSignals /> : <SaCitizenGovernance key={tab} resource={tab === "reviews" ? "reviews" : "profiles"} />}
    </ModuleTabs>
  </section>
}

function SaCitizenSignals() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const [brand, setBrand] = useState("")
  const [status, setStatus] = useState<Status>("PENDING")
  const [page, setPage] = useState(1)
  const [sequence, setSequence] = useState(0)
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const filters = new URLSearchParams({ status, page: String(page) })
    if (brand) filters.set("brand", brand)
    setLoading(true)
    setError(false)
    void fetch(`/api/super/citizen?${filters}`, { signal: controller.signal })
      .then(result => {
        if (!result.ok) throw Error("Chargement impossible")
        return result.json() as Promise<Data>
      })
      .then(result => {
        if (controller.signal.aborted) return
        if (page > result.pageCount) setPage(result.pageCount)
        else setData(result)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [brand, status, page, sequence])

  function choose(row: Row, action: Decision["action"]) {
    setReason("")
    setDecision({ row, action })
  }

  async function save() {
    if (!decision || reason.trim().length < 5) return
    setSaving(true)
    try {
      const result = await fetch("/api/super/citizen", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: decision.row.id, brandSlug: decision.row.brandSlug, action: decision.action, reason: reason.trim() }),
      })
      const body = await result.json().catch(() => null)
      if (result.status === 404 || result.status === 409 || result.ok) {
        setDecision(null)
        setSequence(value => value + 1)
      }
      if (!result.ok) throw Error(body?.error ?? "La décision n’a pas été enregistrée.")
      toast.success(decision.action === "VALIDATE" ? "Signalement examiné" : "Signalement écarté")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La décision n’a pas été enregistrée.")
    } finally { setSaving(false) }
  }

  const columns: DataViewColumn<Row>[] = [
    { key: "station", header: "Station", sortValue: row => row.stationLabel, render: row => <div><p className="font-medium">{row.stationLabel}</p><p className="text-xs text-muted-foreground">{row.brandName}{row.stationCode && ` · ${row.stationCode}`}</p></div> },
    { key: "report", header: "Signalement", render: row => <div className="max-w-xl break-words"><p className="font-medium">{CONTRIBUTION_TYPE_LABELS[row.type] ?? row.type}</p><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{row.comment}</p></div> },
    { key: "createdAt", header: "Reçu le", sortValue: row => row.createdAt, render: row => date.format(new Date(row.createdAt)) },
    { key: "decision", header: "Traitement", render: row => row.status === "PENDING" ? (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!canWrite || loading} onClick={() => choose(row, "VALIDATE")}><Check aria-hidden className="h-4 w-4" /> Confirmer l’examen</Button>
        <Button size="sm" variant="ghost" disabled={!canWrite || loading} onClick={() => choose(row, "REJECT")}><X aria-hidden className="h-4 w-4" /> Écarter</Button>
      </div>
    ) : row.updatedAt ? date.format(new Date(row.updatedAt)) : "Date indisponible" },
  ]

  return <section className="space-y-4" aria-label="Signalements citoyens">
    <div className="flex justify-end"><Button variant="outline" size="sm" disabled={loading} onClick={() => setSequence(value => value + 1)}>
      <RefreshCw aria-hidden className="h-4 w-4" /> Actualiser
    </Button></div>
    <div className="grid gap-3 sm:grid-cols-3">
      {statuses.map(key => <KpiCard key={key} label={labels[key]} value={data?.counts[key] ?? "—"} icon={Inbox} />)}
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-sm"><span className="block">Enseigne</span>
        <select className="h-9 rounded-md border bg-background px-2" value={brand} onChange={event => { setBrand(event.target.value); setPage(1) }}>
          <option value="">Toutes les enseignes</option>
          {data?.brands.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
        </select>
      </label>
      <div role="group" aria-label="État du signalement" className="flex flex-wrap gap-1">
        {statuses.map(key => <Button key={key} size="sm" aria-pressed={key === status} variant={key === status ? "default" : "outline"}
          onClick={() => { setStatus(key); setPage(1) }}>{labels[key]}</Button>)}
      </div>
    </div>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Chargement des signalements…</p>
      : error ? <p role="status" className="text-sm text-destructive">Impossible de charger les signalements.</p>
      : data && <>
        <DataViews rows={data.rows} rowKey={row => row.id} columns={columns} viewKey="sa-citizen-signals" emptyMessage="Aucun signalement dans ce périmètre." />
        {data.pageCount > 1 && <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédente</Button>
          <span className="text-xs text-muted-foreground">Page {page} sur {data.pageCount}</span>
          <Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => setPage(page + 1)}>Suivante</Button>
        </div>}
      </>}
    <Dialog open={!!decision} onOpenChange={open => { if (!open && !saving) setDecision(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{decision?.action === "REJECT" ? "Écarter le signalement" : "Confirmer l’examen"}</DialogTitle>
          <DialogDescription>{decision?.row.stationLabel} · {decision?.row.brandName}. Le statut sera visible pour l’automobiliste. La fiche station se modifie séparément.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="citizen-reason">Motif de la décision</Label>
          <Textarea id="citizen-reason" value={reason} maxLength={300} rows={4} onChange={event => setReason(event.target.value)} disabled={saving} />
          <p className="text-xs text-muted-foreground">5 à 300 caractères. Le motif est conservé dans le journal.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDecision(null)} disabled={saving}>Annuler</Button>
          <Button onClick={() => void save()} disabled={saving || reason.trim().length < 5}>Enregistrer la décision</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
