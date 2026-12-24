"use client"

import { useEffect, useState } from "react"
import { ClipboardList, Pencil, RefreshCw, UsersRound } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { ModuleTabs } from "@/components/shell/module-tabs"
import { KpiCard } from "@/components/shell/kpi-card"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAppStore } from "@/store/app-store"
import type { inspectMissions } from "@/lib/missions-v2/platform-followup"

type Snapshot = Awaited<ReturnType<typeof inspectMissions>>
type Mission = Omit<Snapshot["campaigns"][number], "dateStart" | "dateEnd"> & { dateStart: string | null; dateEnd: string | null }
type Agent = Snapshot["agents"][number]
type Data = Omit<Snapshot, "campaigns"> & { campaigns: Mission[] }
const statusLabels: Record<string, string> = { DRAFT: "Brouillon", LAUNCHED: "Lancée", CLOSED: "Clôturée", CANCELLED: "Annulée", ARCHIVED: "Archivée" }
const followLabels = { REQUESTED: "En attente de prise en charge", ACKNOWLEDGED: "Pris en charge", CLOSED: "Suivi clôturé" }
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeZone: "Africa/Tunis" })
const total = (visits: Record<string, number>) => Object.entries(visits).reduce((sum, [status, count]) => status === "CANCELLED" ? sum : sum + count, 0)

export function SaMissions() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const [tenants, setTenants] = useState<{ id: string; name: string }[] | null>(null)
  const [tenantId, setTenantId] = useState("")
  const [tab, setTab] = useState("campaigns")
  const [status, setStatus] = useState("")
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState<Mission | null>(null)
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const url = "/api/super/missions"
  useEffect(() => {
    if (!tenantId && tenants) return
    const controller = new AbortController()
    setLoading(true); setError("")
    const params = new URLSearchParams({ tenantId, page: String(page) })
    if (status) params.set("status", status)
    void fetch(tenantId ? url + "?" + params : url, { signal: controller.signal }).then(async response => {
      const data = await response.json()
      if (!response.ok) throw Error(data.error || "Supervision indisponible.")
      if (controller.signal.aborted) return
      if (!tenantId) setTenants(data.tenants)
      else if (page > data.pageCount) setPage(data.pageCount)
      else setData(data)
    }).catch(error => { if (!controller.signal.aborted) setError(error.message || "Supervision indisponible.") })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [tenantId, tenants, reload, status, page])
  const snapshot = data?.tenant.id === tenantId ? data : null
  const isOpen = selected?.followUp?.state === "REQUESTED" || selected?.followUp?.state === "ACKNOWLEDGED"

  async function save() {
    if (!selected || !snapshot || message.trim().length < 5) return
    setSaving(true)
    try {
      const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        tenantId: snapshot.tenant.id, campaignId: selected.id, action: isOpen ? "CLOSE" : "REQUEST",
        version: selected.followUp?.version ?? 0, message: message.trim(),
      }) })
      const payload = await response.json().catch(() => null)
      if (response.ok || response.status === 404 || response.status === 409) {
        setSelected(null); setReload(value => value + 1)
      }
      if (!response.ok) throw Error(payload?.error || "Le suivi n’a pas été enregistré.")
      toast.success(isOpen ? "Suivi clôturé" : "Demande visible dans la mission de l’enseigne")
    } catch (error) { toast.error(error instanceof Error ? error.message : "Le suivi n’a pas été enregistré.") }
    finally { setSaving(false) }
  }

  const missions: DataViewColumn<Mission>[] = [
    { key: "title", header: "Mission", sortValue: row => row.title, render: row => <div className="space-y-1">
      <p className="font-semibold">{row.title}</p><Badge variant="outline">{statusLabels[row.status] ?? row.status}</Badge></div> },
    { key: "period", header: "Période terrain", render: row => row.dateStart && row.dateEnd
      ? `${date.format(new Date(row.dateStart))} – ${date.format(new Date(row.dateEnd))}` : "À renseigner" },
    { key: "progress", header: "Avancement", render: row => <div className="text-sm">
      <p>{row.visits.VALIDATED ?? 0} validée(s) sur {total(row.visits)}</p>
      <p className="text-xs text-muted-foreground">{row.visits.IN_PROGRESS ?? 0} en cours · {row.visits.SUBMITTED ?? 0} à valider · {row.visits.CHANGES_REQUESTED ?? 0} à compléter</p>
    </div> },
    { key: "followup", header: "Suivi plateforme", render: row => <div className="flex flex-wrap items-center gap-2">
      {row.followUp && <Badge variant="outline">{followLabels[row.followUp.state]}</Badge>}
      <Button variant="outline" size="sm" disabled={loading} onClick={() => { setSelected(row); setMessage("") }}>
        <Pencil className="h-4 w-4" aria-hidden /> Ouvrir
      </Button>
    </div> },
  ]
  const agents: DataViewColumn<Agent>[] = [
    { key: "name", header: "Intervenant", sortValue: row => row.name, render: row => <div>
      <p className="font-semibold">{row.name}</p><span className="text-xs text-muted-foreground">{row.active ? "Compte actif" : "Compte désactivé"}</span>
    </div> },
    { key: "assigned", header: "Affectées", sortValue: row => total(row.visits), render: row => total(row.visits) },
    { key: "waiting", header: "À démarrer", render: row => row.visits.ASSIGNED ?? 0 },
    { key: "progress", header: "En cours", render: row => (row.visits.IN_PROGRESS ?? 0) + (row.visits.CHANGES_REQUESTED ?? 0) },
    { key: "submitted", header: "À valider", render: row => row.visits.SUBMITTED ?? 0 },
    { key: "valid", header: "Validées", render: row => row.visits.VALIDATED ?? 0 },
  ]

  return <section className="space-y-4" aria-labelledby="sa-missions-title">
    <ModuleHeader title="Missions et agents" id="sa-missions-title" icon={ClipboardList}
      description="Suivez l’avancement par enseigne et consignez les demandes de suivi adressées à ses responsables."
      actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => {
        if (tenantId || !tenants) setReload(value => value + 1)
        else setTenants(null)
      }}><RefreshCw className="h-4 w-4" aria-hidden /> Actualiser</Button>} />
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="sa-missions-tenant">Enseigne</Label>
      <select id="sa-missions-tenant" className="h-9 rounded-md border bg-background px-2" value={tenantId} disabled={!tenants || saving}
        onChange={event => { setTenantId(event.target.value); setData(null); setPage(1); setStatus("") }}>
        <option value="">Sélectionner une enseigne</option>
        {tenants?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading && <p role="status" className="text-sm text-muted-foreground">Chargement des missions…</p>}
    {snapshot && !error && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Missions lancées" value={snapshot.stats.active} />
        <KpiCard label="Missions hors délai avec visites ouvertes" value={snapshot.stats.overdue} />
        <KpiCard label="Rapports à valider" value={snapshot.stats.backlog} />
      </div>
      <ModuleTabs value={tab} onChange={setTab} label="Suivi des missions et agents" items={[
        { id: "campaigns", label: "Missions", icon: ClipboardList }, { id: "agents", label: "Agents", icon: UsersRound },
      ]}>
        {tab === "campaigns" ? <>
          <div className="mb-3 flex items-center gap-2"><Label htmlFor="sa-missions-state">État de la mission</Label>
            <select id="sa-missions-state" className="h-9 rounded-md border bg-background px-2" value={status}
              onChange={event => { setStatus(event.target.value); setPage(1) }}>
              <option value="">Tous les états</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <DataViews rows={snapshot.campaigns} columns={missions} rowKey={row => row.id} viewKey="sa-missions" emptyMessage="Aucune mission pour ces filtres." />
          {snapshot.pageCount > 1 && <div className="mt-3 flex items-center justify-end gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Précédente</Button>
            <span className="text-xs text-muted-foreground">Page {page} sur {snapshot.pageCount}</span>
            <Button size="sm" variant="outline" disabled={page >= snapshot.pageCount || loading} onClick={() => setPage(page + 1)}>Suivante</Button>
          </div>}
        </> : <>
          <p className="mb-3 text-sm text-muted-foreground">Affectations des missions lancées.</p>
          {snapshot.unavailableAssignments > 0 && <p className="mb-3 text-xs text-muted-foreground">{snapshot.unavailableAssignments} intervenant(s) affecté(s) sans compte disponible dans cette enseigne.</p>}
          <DataViews rows={snapshot.agents} columns={agents} rowKey={row => row.id} viewKey="sa-mission-agents" emptyMessage="Aucun intervenant affecté aux missions lancées." />
        </>}
      </ModuleTabs>
    </>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open && !saving) setSelected(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suivi de la mission</DialogTitle>
          <DialogDescription>{snapshot?.tenant.name} · {selected?.title}</DialogDescription>
        </DialogHeader>
        {selected?.followUp && <div className="space-y-2 rounded-md border p-3 text-sm">
          <Badge variant="outline">{followLabels[selected.followUp.state]}</Badge>
          <p className="whitespace-pre-wrap break-words">{selected.followUp.request}</p>
          {selected.followUp.response && <p className="whitespace-pre-wrap break-words">Réponse · {selected.followUp.response}</p>}
          {selected.followUp.closing && <p className="whitespace-pre-wrap break-words">Clôture · {selected.followUp.closing}</p>}
        </div>}
        {canWrite && <div className="space-y-1"><Label htmlFor="sa-missions-message">{isOpen ? "Motif de clôture" : "Message au responsable de l’enseigne"}</Label>
          <Textarea id="sa-missions-message" maxLength={500} rows={3} value={message} disabled={saving}
            onChange={event => setMessage(event.target.value)} /></div>}
        <DialogFooter>
          <Button variant="outline" size="sm" disabled={saving} onClick={() => setSelected(null)}>Fermer</Button>
          {canWrite && <Button size="sm" disabled={saving || message.trim().length < 5}
            onClick={() => void save()}>{isOpen ? "Clôturer le suivi" : "Demander un suivi"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
