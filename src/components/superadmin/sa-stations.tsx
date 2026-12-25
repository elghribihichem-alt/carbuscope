"use client"

import { useEffect, useState } from "react"
import { Activity, CircleOff, ClipboardCheck, Fuel, Search, Signpost } from "lucide-react"
import { ModuleHeader } from "@/components/shell/module-page"
import { ModuleTabs } from "@/components/shell/module-tabs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SaMouvements } from "./sa-mouvements"
import { SaStationCorrections } from "./sa-station-corrections"
import { SaStationsEcartees } from "./sa-stations-ecartees"
import { SaStationsSituations } from "./sa-stations-situations"

type Account = { id: string; name: string; profile: string }
type Tenant = { id: string; name: string }
type Row = { id: string; code: string; name: string; brand: string | null; governorate: string; delegation: string; address: string; status: string }
type Context = { tenantId: string; accountId: string | null; accounts: Account[] }
type Result = Context & ({ state: "ready"; rows: Row[]; total: number; page: number; pageCount: number } |
  { state: "contract-blocked" | "module-blocked" | "no-account" })
const endpoint = "/api/super/stations/visibility"
const field = "h-9 min-w-0 rounded-md border bg-background px-2 text-sm"
const scopes = { own: "Mon enseigne", all: "Toutes les enseignes", competitors: "Concurrents uniquement" } as const
const status: Record<string, string> = { ACTIVE: "Active", CLOSED: "Fermée", RENOVATION: "En rénovation", PROJECT: "En projet", UNKNOWN: "Indéterminé" }
const unavailable = {
  "contract-blocked": "Le contrat bloque actuellement l’accès de cette enseigne.",
  "module-blocked": "La Matrice ne donne pas accès au Réseau de stations pour ce compte.",
  "no-account": "Aucun compte actif affecté à un profil dans cette enseigne.",
}
const columns: DataViewColumn<Row>[] = [
  { key: "station", header: "Station", render: row => <div><p className="font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.code}</p></div> },
  { key: "brand", header: "Enseigne de la station", render: row => row.brand ?? "Sans enseigne" },
  { key: "territory", header: "Localisation", render: row => <div><p>{[row.governorate, row.delegation].filter(Boolean).join(" · ") || "Non renseignée"}</p>{row.address && <p className="text-xs text-muted-foreground">{row.address}</p>}</div> },
  { key: "status", header: "Statut", render: row => <Badge variant="outline">{status[row.status] ?? row.status}</Badge> },
]

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  const data = await response.json() as T & { error?: string }
  if (!response.ok) throw Error(data.error ?? "Registre des stations indisponible.")
  return data
}

function StationVisibility() {
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [tenantId, setTenantId] = useState("")
  const [accountId, setAccountId] = useState("")
  const [scope, setScope] = useState<keyof typeof scopes>("own")
  const [draft, setDraft] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState("")
  const [last, setLast] = useState<{ key: string; data?: Result; error?: string } | null>(null)
  const query = new URLSearchParams({ tenantId, scope, search, page: String(page) })
  if (accountId) query.set("accountId", accountId)
  const url = `${endpoint}?${query}`
  const key = `${url}:${reload}`
  const current = last?.key === key ? last : null
  const data = current?.data
  const context = last?.data?.tenantId === tenantId ? last.data : null

  useEffect(() => {
    if (tenants) return
    const controller = new AbortController()
    void read<{ tenants: Tenant[] }>(endpoint, controller.signal).then(result => {
      if (!controller.signal.aborted) { setTenants(result.tenants); setError("") }
    }).catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message) })
    return () => controller.abort()
  }, [tenants, reload])

  useEffect(() => {
    if (!tenantId) return
    const controller = new AbortController()
    void read<Result>(url, controller.signal).then(data => {
      if (!controller.signal.aborted) setLast({ key, data })
    }).catch((cause: Error) => { if (!controller.signal.aborted) setLast({ key, error: cause.message }) })
    return () => controller.abort()
  }, [tenantId, key, url])

  return <section className="space-y-4" aria-labelledby="sa-stations-visible">
    <ModuleHeader title="Stations visibles par enseigne" id="sa-stations-visible" headingLevel={2} icon={Fuel}
      description="Consultez le catalogue tel qu’il apparaît dans Mes stations pour le compte sélectionné."
      actions={<Button variant="outline" size="sm" onClick={() => setReload(value => value + 1)}>Actualiser</Button>} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1"><Label htmlFor="sa-stations-tenant">Enseigne</Label>
        <select id="sa-stations-tenant" className={field} value={tenantId} disabled={!tenants?.length} onChange={event => {
          setTenantId(event.target.value); setAccountId(""); setScope("own"); setDraft(""); setSearch(""); setPage(1)
        }}>
          <option value="">Sélectionner une enseigne</option>
          {tenants?.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
        </select>
      </div>
      {context && context.accounts.length > 0 && <div className="grid gap-1"><Label htmlFor="sa-stations-account">Compte de référence</Label>
        <select id="sa-stations-account" className={field} value={accountId || context.accountId || ""} onChange={event => { setAccountId(event.target.value); setPage(1) }}>
          {context.accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {account.profile}</option>)}
        </select>
      </div>}
      {tenantId && <div className="grid gap-1"><Label htmlFor="sa-stations-scope">Périmètre</Label>
        <select id="sa-stations-scope" className={field} value={scope} onChange={event => { setScope(event.target.value as keyof typeof scopes); setPage(1) }}>
          {Object.entries(scopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>}
      {tenantId && <form className="flex items-end gap-1" onSubmit={event => { event.preventDefault(); setSearch(draft.trim()); setPage(1) }}>
        <div className="grid gap-1"><Label htmlFor="sa-stations-search">Rechercher</Label><Input id="sa-stations-search" className="h-9" maxLength={120} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Nom, code ou localité" /></div>
        <Button type="submit" size="icon" variant="outline" className="h-9 w-9" aria-label="Appliquer la recherche"><Search className="h-4 w-4" aria-hidden /></Button>
      </form>}
    </div>
    {!tenants && !error && <p role="status" className="text-sm text-muted-foreground">Chargement des enseignes…</p>}
    {tenants?.length === 0 && <p className="text-sm text-muted-foreground">Aucune enseigne sous contrat.</p>}
    {tenantId && !current && <p role="status" className="text-sm text-muted-foreground">Chargement des stations…</p>}
    {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
    {data && data.state !== "ready" && <p role="status" className="text-sm text-muted-foreground">{unavailable[data.state]}</p>}
    {data?.state === "ready" && <>
      <p role="status" className="text-sm text-muted-foreground">{data.total.toLocaleString("fr-TN")} station(s) visible(s)</p>
      <DataViews rows={data.rows} columns={columns} rowKey={row => row.id} viewKey="sa-stations-visible"
        emptyMessage="Aucune station visible dans ce périmètre." />
      {data.pageCount > 1 && <div className="flex flex-wrap items-center justify-end gap-2" aria-label="Pagination du registre">
        <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Précédente</Button>
        <span className="text-sm text-muted-foreground">Page {data.page} sur {data.pageCount}</span>
        <Button variant="outline" size="sm" disabled={data.page >= data.pageCount} onClick={() => setPage(data.page + 1)}>Suivante</Button>
      </div>}
    </>}
  </section>
}

export function SaStations() {
  const [view, setView] = useState("visibility")
  return <ModuleTabs value={view} onChange={setView} label="Réseau de stations" items={[
    { id: "visibility", label: "Stations visibles", icon: Fuel },
    { id: "corrections", label: "Demandes de correction", icon: ClipboardCheck },
    { id: "mouvements", label: "Mouvements proposés", icon: Activity },
    { id: "situations", label: "Situations", icon: Signpost },
    { id: "ecartees", label: "Stations écartées", icon: CircleOff },
  ]}>
    {view === "visibility" ? <StationVisibility /> : view === "situations" ? <SaStationsSituations /> : view === "mouvements" ? <SaMouvements /> : view === "ecartees" ? <SaStationsEcartees /> : <SaStationCorrections />}
  </ModuleTabs>
}
