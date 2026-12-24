"use client"

import { useEffect, useState } from "react"
import { Fuel, Pencil, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { KpiCard } from "@/components/shell/kpi-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAppStore } from "@/store/app-store"
import type { listStationCorrections } from "@/lib/station-corrections"

type Result = Awaited<ReturnType<typeof listStationCorrections>>
type DTO = Omit<Result, "rows"> & { rows: (Omit<Result["rows"][number], "submittedAt" | "stationUpdatedAt" | "lastVerified"> & {
  submittedAt: string; stationUpdatedAt: string | null; lastVerified: string | null
})[] }
type Row = DTO["rows"][number]
type Fields = NonNullable<Row["station"]>
type Action = "APPLIED" | "DEFERRED" | "DISMISSED"
const labels = { PENDING: "À traiter", DEFERRED: "À vérifier", APPLIED: "Corrigées", DISMISSED: "Classées" }
const stati = { ACTIVE: "Active", CLOSED: "Fermée", RENOVATION: "En rénovation", PROJECT: "En projet", UNKNOWN: "Indéterminé" }
const keys = Object.keys(labels) as Array<keyof typeof labels>
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })
const selectStyle = "h-9 rounded-md border bg-background px-2"

export function SaStationCorrections() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const [brand, setBrand] = useState("")
  const [state, setState] = useState<keyof typeof labels>("PENDING")
  const [page, setPage] = useState(1)
  const [sequence, setSequence] = useState(0)
  const [data, setData] = useState<DTO | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [row, setRow] = useState<Row | null>(null)
  const [action, setAction] = useState<Action>("DEFERRED")
  const [reason, setReason] = useState("")
  const [source, setSource] = useState("")
  const [draft, setDraft] = useState<Fields | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ state, page: String(page) })
    if (brand) params.set("brand", brand)
    setLoading(true)
    setError("")
    void fetch("/api/super/stations/corrections?" + params, { signal: controller.signal })
      .then(async response => {
        const result = await response.json()
        if (!response.ok) throw Error(result.error || "Registre indisponible.")
        if (controller.signal.aborted) return
        if (page > result.pageCount) setPage(result.pageCount)
        else setData(result)
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message || "Registre indisponible.") })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [brand, state, page, sequence])

  const patch = row?.station && draft ? Object.fromEntries(Object.entries(draft).filter(([key, value]) => value !== row.station?.[key as keyof Fields])) : {}
  function open(target: Row) {
    setRow(target); setAction("DEFERRED"); setSource(""); setReason(""); setDraft(target.station ? { ...target.station } : null)
  }
  async function save() {
    if (!row) return
    setSaving(true)
    try {
      const body = { id: row.id, brandSlug: row.brandSlug, version: row.version, action, reason: reason.trim() }
      const correction = action === "APPLIED" ? { ...body, source: source.trim(), patch, stationVersion: `${row.stationUpdatedAt}:0` } : body
      const response = await fetch("/api/super/stations/corrections", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(correction),
      })
      const result = await response.json().catch(() => null)
      if (response.ok || response.status === 409 || response.status === 404) {
        setRow(null); setSequence(value => value + 1)
      }
      if (!response.ok) throw Error(result?.error || "La décision n’a pas été enregistrée.")
      toast.success(action === "APPLIED" ? "Correction appliquée au référentiel commun" : "Décision enregistrée")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La décision n’a pas été enregistrée.")
    } finally { setSaving(false) }
  }
  const columns: DataViewColumn<Row>[] = [
    { key: "station", header: "Station", sortValue: row => row.stationLabel, render: row => <div>
      <p className="font-semibold">{row.stationLabel}</p>
      <p className="text-xs text-muted-foreground">{[row.brandName, row.stationCode].filter(Boolean).join(" · ")}</p>
      {!row.station && <Badge variant="outline">Fiche commune indisponible dans cette enseigne</Badge>}
    </div> },
    { key: "comment", header: "Demande automobiliste", render: row => <p className="max-w-lg whitespace-pre-wrap break-words text-sm">{row.comment}</p> },
    { key: "date", header: "Reçue le", sortValue: row => row.submittedAt, render: row => date.format(new Date(row.submittedAt)) },
    { key: "decision", header: "Traitement", render: row => <div className="max-w-sm space-y-1">
      <Badge variant="outline">{labels[row.state]}</Badge>
      {row.previousReason && <p className="whitespace-pre-wrap break-words text-xs">{row.previousReason}</p>}
      {row.previousSource && <p className="break-words text-xs text-muted-foreground">Source · {row.previousSource}</p>}
      {(row.state === "PENDING" || row.state === "DEFERRED") &&
        <Button variant="outline" size="sm" disabled={!canWrite || loading} onClick={() => open(row)}>
          <Pencil className="h-4 w-4" aria-hidden /> Examiner
        </Button>}
    </div> },
  ]

  return <section className="space-y-4" aria-labelledby="sa-stations-title">
    <ModuleHeader title="Réseau de stations" id="sa-stations-title" headingLevel={2} icon={Fuel}
      description="Vérifiez les demandes de correction reçues sur les fiches communes."
      actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => setSequence(value => value + 1)}>
        <RefreshCw className="h-4 w-4" aria-hidden /> Actualiser
      </Button>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {keys.map(key => <KpiCard key={key} label={labels[key]} value={loading || error ? "—" : data?.totals[key] ?? "—"} />)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="sa-corrections-brand">Enseigne</Label>
      <select id="sa-corrections-brand" className={selectStyle} value={brand} onChange={event => { setBrand(event.target.value); setPage(1) }}>
        <option value="">Toutes les enseignes</option>
        {data?.brands.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
      </select>
      <div role="group" className="flex flex-wrap gap-1" aria-label="Décision de la plateforme">
        {keys.map(key => <Button key={key} size="sm" variant={key === state ? "default" : "outline"} aria-pressed={key === state}
          onClick={() => { setState(key); setPage(1) }}>{labels[key]}</Button>)}
      </div>
    </div>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Chargement des demandes…</p>
      : error ? <p role="alert" className="text-sm text-destructive">{error}</p>
      : data && <>
        <DataViews rows={data.rows} columns={columns} rowKey={row => row.id} viewKey="sa-station-corrections"
          emptyMessage="Aucune demande de correction dans ce périmètre." />
        {data.pageCount > 1 && <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédente</Button>
          <span className="text-xs text-muted-foreground">Page {page} sur {data.pageCount}</span>
          <Button variant="outline" size="sm" disabled={page >= data.pageCount} onClick={() => setPage(page + 1)}>Suivante</Button>
        </div>}
      </>}
    <Dialog open={!!row} onOpenChange={open => { if (!open && !saving) setRow(null) }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Examiner la demande de correction</DialogTitle>
          <DialogDescription>{row?.stationLabel} · {row?.brandName}</DialogDescription>
        </DialogHeader>
        <p className="whitespace-pre-wrap break-words rounded-md border p-3 text-sm">{row?.comment}</p>
        <div className="space-y-1">
          <Label htmlFor="sa-corrections-action">Décision</Label>
          <select id="sa-corrections-action" className={selectStyle + " w-full"} value={action} disabled={saving}
            onChange={event => setAction(event.target.value as Action)}>
            <option value="DEFERRED">À vérifier</option><option value="DISMISSED">Classer la demande</option>
            {row?.station && <option value="APPLIED">Corriger le référentiel commun</option>}
          </select>
        </div>
        {action === "APPLIED" && draft && row?.station && <div className="space-y-3 rounded-md border p-3">
          <p className="text-xs text-muted-foreground">
            {row.lastVerified ? `Vérification précédente · ${date.format(new Date(row.lastVerified))}` : "Dernière vérification non renseignée."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">Nom<Input value={draft.name} maxLength={120} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
            <label className="space-y-1 text-sm">Adresse<Input value={draft.address} maxLength={200} onChange={event => setDraft({ ...draft, address: event.target.value })} /></label>
            <div className="space-y-1"><Label htmlFor="sa-corrections-status">Statut de la station</Label>
              <select id="sa-corrections-status" className={selectStyle + " w-full"} value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
                {Object.entries(stati).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            <fieldset className="flex flex-wrap items-center gap-3 text-sm">
              <label><input type="checkbox" className="mr-1" checked={draft.open24} onChange={event => setDraft({ ...draft, open24: event.target.checked })} />Ouverte 24 h/24</label>
              <label><input type="checkbox" className="mr-1" checked={draft.open7j} onChange={event => setDraft({ ...draft, open7j: event.target.checked })} />Ouverte 7 j/7</label>
            </fieldset>
          </div>
          <div className="space-y-1"><Label htmlFor="sa-corrections-source">Source de vérification</Label>
            <Input id="sa-corrections-source" value={source} maxLength={300} onChange={event => setSource(event.target.value)} />
          </div>
        </div>}
        <div className="space-y-1">
          <Label htmlFor="sa-corrections-reason">Motif de la décision</Label>
          <Textarea id="sa-corrections-reason" value={reason} maxLength={400} rows={3} disabled={saving} onChange={event => setReason(event.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => setRow(null)}>Annuler</Button>
          <Button disabled={saving || reason.trim().length < 5 || (action === "APPLIED" && (!Object.keys(patch).length || source.trim().length < 5))}
            onClick={() => void save()}>{action === "APPLIED" ? "Appliquer la correction" : "Enregistrer la décision"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
