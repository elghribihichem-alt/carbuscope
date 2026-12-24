"use client"

import { useEffect, useState } from "react"
import { ClipboardCheck, Link2, MapPin, Pencil, RefreshCw, Route } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { ModuleTabs } from "@/components/shell/module-tabs"
import { KpiCard } from "@/components/shell/kpi-card"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAppStore } from "@/store/app-store"
import type { inspectTraffic } from "@/lib/platform-traffic"

type Snapshot = Awaited<ReturnType<typeof inspectTraffic>>
type Register = keyof Snapshot["registers"]
type Row = Snapshot["registers"][Register][number]
const tabs = [
  { id: "segments", label: "Tronçons et comptages", icon: Route },
  { id: "zones", label: "Zones et cités", icon: MapPin },
  { id: "links", label: "Rattachements de stations", icon: Link2 },
] as const
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })
function assessment(row: Row) {
  if (row.shared) return "Référentiel commun"
  if (!row.review) return "À examiner"
  if (row.review.sourceVersion !== row.version) return "À réexaminer"
  return row.review.status === "CHECKED" ? "Examiné" : "À revoir"
}

export function SaTraffic() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const [tenants, setTenants] = useState<{ id: string; name: string }[] | null>(null)
  const [tenantId, setTenantId] = useState("")
  const [register, setRegister] = useState<Register>("segments")
  const [origin, setOrigin] = useState("")
  const [governorate, setGovernorate] = useState("")
  const [data, setData] = useState<Snapshot | null>(null)
  const [error, setError] = useState("")
  const [request, setRequest] = useState(0)
  const [loading, setLoading] = useState(false)
  const [target, setTarget] = useState<Row | null>(null)
  const [reason, setReason] = useState("")
  const [status, setStatus] = useState<"CHECKED" | "NEEDS_REVIEW">("CHECKED")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!tenantId && tenants) return
    const controller = new AbortController()
    setLoading(true)
    setError("")
    const options = tenantId ? "?" + new URLSearchParams({ tenantId }) : ""
    void fetch("/api/super/traffic" + options, { signal: controller.signal })
      .then(async response => {
        const result = await response.json()
        if (!response.ok) throw Error(result.error || "Registre indisponible.")
        if (controller.signal.aborted) return
        if (tenantId) setData(result)
        else setTenants(result.tenants)
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message || "Registre indisponible.") })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [tenantId, tenants, request])

  const snapshot = data?.tenant.id === tenantId ? data : null
  const allRows = snapshot?.registers[register] ?? []
  const governorates = [...new Set(allRows.flatMap(row => row.governorate ? [row.governorate] : []))].sort((a, b) => a.localeCompare(b, "fr"))
  const rows = allRows.filter(row => (!governorate || row.governorate === governorate) &&
    (!origin || row.shared === (origin === "common")))

  async function save() {
    if (!snapshot || !target || reason.trim().length < 5) return
    setSaving(true)
    try {
      const response = await fetch("/api/super/traffic", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: snapshot.tenant.id, register, id: target.id, sourceVersion: target.version,
          reviewVersion: target.review?.version ?? 0, status, reason: reason.trim() }),
      })
      const body = await response.json().catch(() => null)
      if (response.ok || response.status === 409 || response.status === 404) {
        setTarget(null)
        setRequest(value => value + 1)
      }
      if (!response.ok) throw Error(body?.error || "Contrôle indisponible.")
      toast.success("Contrôle qualité enregistré")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Contrôle indisponible.")
    } finally { setSaving(false) }
  }

  const columns: DataViewColumn<Row>[] = [
    { key: "title", header: "Fiche", sortValue: row => row.title, render: row => <div>
      <p className="font-semibold">{row.title}</p>
      <p className="text-xs text-muted-foreground">{row.governorate ?? "Gouvernorat indisponible"} · {row.shared ? "Socle commun" : snapshot?.tenant.name}</p>
    </div> },
    { key: "source", header: "Données et source", render: row => <div className="max-w-lg space-y-1 break-words">
      {row.detail && <p>{row.detail}</p>}
      <p className="text-xs text-muted-foreground">{row.source ?? "Source indisponible"}</p>
      {row.note && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{row.note}</p>}
    </div> },
    { key: "quality", header: "Contrôle qualité", render: row => <div className="max-w-md space-y-1">
      <Badge variant={row.review?.status === "NEEDS_REVIEW" && row.review.sourceVersion === row.version ? "destructive" : "outline"}>{assessment(row)}</Badge>
      {row.issues.map(issue => <p className="text-xs text-muted-foreground" key={issue}>{issue}</p>)}
      {row.review && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
        {row.review.checkedBy} · {date.format(new Date(row.review.checkedAt))} · {row.review.reason}
      </p>}
    </div> },
    { key: "actions", header: "Modifier", render: row => !row.shared &&
      <Button variant="outline" size="sm" disabled={!canWrite || loading} onClick={() => {
        setTarget(row); setStatus(row.review?.status ?? "CHECKED"); setReason("")
      }}><Pencil className="h-4 w-4" aria-hidden /> Examiner</Button> },
  ]

  return <section className="space-y-4" aria-labelledby="sa-traffic-title">
    <ModuleHeader title="Trafic routier" id="sa-traffic-title" icon={Route}
      description="Consultez le socle commun et consignez vos contrôles sur les fiches privées d’une enseigne."
      actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => {
        if (tenantId || !tenants) setRequest(value => value + 1)
        else setTenants(null)
      }}><RefreshCw className="h-4 w-4" aria-hidden /> Actualiser</Button>} />
    <div className="space-y-1 text-sm">
      <Label className="block" htmlFor="sa-traffic-tenant">Enseigne</Label>
      <select id="sa-traffic-tenant" className="h-9 min-w-48 rounded-md border bg-background px-2" value={tenantId} disabled={!tenants || saving}
        onChange={event => { setData(null); setTenantId(event.target.value); setGovernorate(""); setOrigin("") }}>
        <option value="">Sélectionner une enseigne</option>
        {tenants?.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
      </select>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading && <p role="status" className="text-sm text-muted-foreground">Chargement du registre…</p>}
    {snapshot && !error && <>
      <div className="grid gap-3 sm:grid-cols-3">
        {tabs.map(tab => <KpiCard key={tab.id} label={tab.label} icon={tab.icon}
          value={snapshot.registers[tab.id].filter(row => !row.shared).length} sub="Fiches de l’enseigne" />)}
      </div>
      <ModuleTabs value={register} items={[...tabs]} label="Registres Trafic routier" onChange={id => {
        setRegister(id as Register); setGovernorate(""); setOrigin("")
      }}>
        <div className="mb-3 flex flex-wrap gap-3">
          <label className="space-y-1 text-sm"><span className="block">Gouvernorat</span>
            <select className="h-9 rounded-md border bg-background px-2" value={governorate} onChange={event => setGovernorate(event.target.value)}>
              <option value="">Tous les gouvernorats</option>{governorates.map(area => <option key={area}>{area}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm"><span className="block">Origine des fiches</span>
            <select className="h-9 rounded-md border bg-background px-2" value={origin} onChange={event => setOrigin(event.target.value)}>
              <option value="">Toutes les origines</option><option value="tenant">Fiches de l’enseigne</option>
              {register !== "links" && <option value="common">Socle commun</option>}
            </select>
          </label>
        </div>
        <DataViews rows={rows} rowKey={row => `${row.shared}:${row.id}`} columns={columns} viewKey={`sa-traffic-${register}`} emptyMessage="Aucune fiche dans ce périmètre." />
      </ModuleTabs>
    </>}
    <Dialog open={!!target} onOpenChange={open => { if (!open && !saving) setTarget(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4" aria-hidden /> Contrôle qualité</DialogTitle>
          <DialogDescription>{snapshot?.tenant.name} · {target?.title}. Le contrôle est rattaché à cette version de la fiche.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1 text-sm"><Label htmlFor="sa-traffic-decision">Décision</Label>
          <select id="sa-traffic-decision" className="h-9 w-full rounded-md border bg-background px-2" value={status} disabled={saving}
            onChange={event => setStatus(event.target.value === "NEEDS_REVIEW" ? "NEEDS_REVIEW" : "CHECKED")}>
            <option value="CHECKED">Examiné</option><option value="NEEDS_REVIEW">À revoir</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="sa-traffic-reason">Motif du contrôle</Label>
          <Textarea id="sa-traffic-reason" value={reason} maxLength={400} rows={4} disabled={saving} onChange={event => setReason(event.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => setTarget(null)}>Annuler</Button>
          <Button disabled={saving || reason.trim().length < 5} onClick={() => void save()}>Enregistrer le contrôle</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
