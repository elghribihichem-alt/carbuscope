"use client"

import { useEffect, useState } from "react"
import { Globe, Pencil, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ACTIVITY_LABELS } from "@/lib/shadow-v2/contracts"
import type { listShadowPublications } from "@/lib/shadow-v2/publication"
import { useAppStore } from "@/store/app-store"

type Result = Awaited<ReturnType<typeof listShadowPublications>>
type Row = Result["rows"][number]
type Action = "PUBLISH" | "DECLINE" | "WITHDRAW"
const labels = { SUBMITTED: "À examiner", PUBLISHED: "Publiées", DECLINED: "Refusées", WITHDRAWN: "Retirées" }
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })
const source = { FIELD: "Passage terrain", DOCUMENT: "Document", INTERVIEW: "Entretien" }
const confidence = { LOW: "Faible", MEDIUM: "Modérée", HIGH: "Élevée" }

export function SaShadowPublications() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const [state, setState] = useState<keyof typeof labels>("SUBMITTED")
  const [tenantId, setTenantId] = useState("")
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<Result | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [row, setRow] = useState<Row | null>(null)
  const [action, setAction] = useState<Action>("PUBLISH")
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const url = "/api/super/shadow/publications"

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    const query = new URLSearchParams({ state, page: String(page) })
    if (tenantId) query.set("tenantId", tenantId)
    void fetch(url + "?" + query, { signal: controller.signal })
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
  }, [state, tenantId, page, reload])

  async function decide() {
    if (!row || !canWrite || reason.trim().length < 5) return
    setSaving(true)
    try {
      const response = await fetch(url, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: row.tenantId, observationId: row.observationId, version: row.version, action, reason: reason.trim() }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok || response.status === 404 || response.status === 409) {
        setRow(null); setReload(value => value + 1)
      }
      if (!response.ok) throw Error(result?.error || "Décision indisponible.")
      toast.success("Décision de publication enregistrée")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Décision indisponible.")
    } finally { setSaving(false) }
  }

  const columns: DataViewColumn<Row>[] = [
    { key: "site", header: "Point proposé", sortValue: row => row.privateLabel,
      render: row => <div><p className="font-semibold">{row.privateLabel}</p><p className="text-xs text-muted-foreground">{row.tenantName}</p></div> },
    { key: "territory", header: "Territoire", render: row => [...row.national.location.governorates, ...row.national.location.delegations].map(area => area.name).join(" · ") },
    { key: "source", header: "Constat", render: row => row.evidence ? <div className="text-sm">
      <p>{source[row.evidence.sourceKind]} · {date.format(new Date(row.evidence.observedAt))}</p>
      <p className="text-xs text-muted-foreground">{ACTIVITY_LABELS[row.evidence.activity]}</p>
    </div> : "Provenance indisponible" },
    { key: "submitted", header: "Proposée le", sortValue: row => row.submittedAt, render: row => date.format(new Date(row.submittedAt)) },
    { key: "action", header: "Dossier", render: target => <Button variant="outline" size="sm" onClick={() => {
      setRow(target); setReason(""); setAction(target.state === "PUBLISHED" ? "WITHDRAW" : "PUBLISH")
    }}><Pencil className="h-4 w-4" aria-hidden /> Ouvrir</Button> },
  ]
  const actionable = canWrite && (row?.state === "SUBMITTED" || row?.state === "PUBLISHED")

  return <section className="space-y-4" aria-labelledby="sa-shadow-title">
    <ModuleHeader title="Shadow Market" id="sa-shadow-title" icon={Globe}
      description="Examinez les propositions de publication au registre national des enseignes habilitées."
      actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => setReload(value => value + 1)}>
        <RefreshCw className="h-4 w-4" aria-hidden /> Actualiser
      </Button>} />
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="sa-shadow-tenant">Enseigne</Label>
      <select id="sa-shadow-tenant" className="h-9 rounded-md border bg-background px-2" value={tenantId}
        onChange={event => { setTenantId(event.target.value); setPage(1) }}>
        <option value="">Toutes les enseignes</option>
        {data?.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
      </select>
      <div className="flex flex-wrap gap-1" role="group" aria-label="État de publication">
        {(Object.keys(labels) as Array<keyof typeof labels>).map(value => <Button key={value} size="sm" aria-pressed={state === value}
          variant={state === value ? "default" : "outline"} onClick={() => { setState(value); setPage(1) }}>{labels[value]}</Button>)}
      </div>
    </div>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Chargement des dossiers…</p>
      : error ? <p role="alert" className="text-sm text-destructive">{error}</p>
      : data && <>
        <DataViews rows={data.rows} columns={columns} rowKey={row => `${row.tenantId}:${row.observationId}`} viewKey="sa-shadow-publications" emptyMessage="Aucune proposition dans ce périmètre." />
        {data.pageCount > 1 && <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédente</Button>
          <span className="text-xs text-muted-foreground">Page {page} sur {data.pageCount}</span>
          <Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => setPage(page + 1)}>Suivante</Button>
        </div>}
      </>}
    <Dialog open={!!row} onOpenChange={open => { if (!open && !saving) setRow(null) }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Dossier de publication Shadow Market</DialogTitle>
          <DialogDescription>{row?.privateLabel} · {row?.tenantName}</DialogDescription>
        </DialogHeader>
        {row && <>
          <div className="space-y-1 rounded-md border p-3 text-sm">
            <p className="font-semibold">Contenu du registre national</p>
            <p>{row.national.label} · {row.national.lat}, {row.national.lng}</p>
            <p>{[...row.national.location.governorates, ...row.national.location.delegations].map(area => area.name).join(" · ")}</p>
          </div>
          <div className="space-y-1 rounded-md border p-3 text-sm">
            <p className="font-semibold">Constat transmis pour examen</p>
            {row.evidence ? <>
              <p>{source[row.evidence.sourceKind]} · {date.format(new Date(row.evidence.observedAt))} · Confiance {confidence[row.evidence.confidence].toLowerCase()}</p>
              <p className="break-words">{row.evidence.reference}</p>
              {row.evidence.notes && <p className="whitespace-pre-wrap break-words text-muted-foreground">{row.evidence.notes}</p>}
            </> : <p>Provenance indisponible.</p>}
          </div>
          {row.reason && <p className="whitespace-pre-wrap break-words text-sm">Motif précédent · {row.reason}</p>}
          {actionable && <>
            <div className="space-y-1">
              <Label htmlFor="sa-shadow-decision">Décision</Label>
              <select id="sa-shadow-decision" className="h-9 w-full rounded-md border bg-background px-2" value={action}
                disabled={saving} onChange={event => setAction(event.target.value as Action)}>
                {row.state === "PUBLISHED" ? <option value="WITHDRAW">Retirer du registre national</option> : <>
                  <option value="PUBLISH" disabled={!row.evidence}>Publier au niveau national</option>
                  <option value="DECLINE">Refuser la publication</option>
                </>}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sa-shadow-reason">Motif de la décision</Label>
              <Textarea value={reason} id="sa-shadow-reason" maxLength={400} rows={3} disabled={saving}
                onChange={event => setReason(event.target.value)} />
            </div>
          </>}
        </>}
        <DialogFooter>
          <Button size="sm" variant="outline" disabled={saving} onClick={() => setRow(null)}>Fermer</Button>
          {actionable && <Button size="sm" disabled={saving || reason.trim().length < 5 || (action === "PUBLISH" && !row?.evidence)}
            onClick={() => void decide()}>Enregistrer la décision</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
