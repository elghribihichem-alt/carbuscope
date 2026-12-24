"use client"

import { useEffect, useState } from "react"
import { ClipboardCheck, RefreshCw } from "lucide-react"
import { ModuleHeader } from "@/components/shell/module-page"
import { KpiCard } from "@/components/shell/kpi-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type National = {
  tenants: { id: string; name: string }[]
  governorateCoverage: { name: string; stations: number; delegations: number; documented: number }[]
  prices: { fuelType: string; effectiveAt: string; decreeNote: string | null }[]
  scheduledPrices: number
  lastWatch: { ranAt: string; mode: string } | null
  demography: { unknownGovernorates: number; inconsistentCodes: number; orphanCites: number; citesWithoutPopulation: number; sources: string[] }
  unclassifiedStations: { name: string; count: number }[]
  boundaries: { source: string; receivedOn: string } | null
}
type StatusCount = { label: string; count: number }
type TenantStatus = {
  tenantId: string
  contractStatus: string
  stations: { count: number; unverified: number; verifiedAt: string | null }
  radar: { count: number; savedAt: string | null }
  candidates: StatusCount[]
  franchise: StatusCount[]
  mismatches: number
  activityAt: string | null
}
const url = "/api/super/qualite-referentiels"
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" })
const formatDate = (value: string | null) => value ? date.format(new Date(value)) : "Non renseignée"
const fuelLabels: Record<string, string> = { ESSENCE: "Essence", GAZOLE: "Gazole", GPL: "GPL" }

function Distribution({ title, rows }: { title: string; rows: StatusCount[] }) {
  return <div className="space-y-1 rounded-md border p-3">
    <h4 className="text-sm font-semibold">{title}</h4>
    {rows.length ? <ul className="text-sm text-muted-foreground">{rows.map((row, index) =>
      <li key={`${row.label}-${index}`} className="flex justify-between gap-2"><span>{row.label}</span><span>{row.count}</span></li>)}</ul>
      : <p className="text-sm text-muted-foreground">Aucun dossier enregistré.</p>}
  </div>
}

export function SaReferenceQuality() {
  const [revision, setRevision] = useState(0)
  const [tenantId, setTenantId] = useState("")
  const [national, setNational] = useState<{ version: number; data?: National; error?: string } | null>(null)
  const [scoped, setScoped] = useState<{ key: string; data?: TenantStatus; error?: string } | null>(null)
  const nationalResult = national?.version === revision ? national : null
  const tenantKey = `${tenantId}:${revision}`
  const tenantResult = scoped?.key === tenantKey ? scoped : null
  const request = async <T,>(path: string, signal: AbortSignal): Promise<T> => {
    const response = await fetch(path, { signal })
    const data = await response.json() as T & { error?: string }
    if (!response.ok) throw Error(data.error ?? "Relevé indisponible.")
    return data
  }

  useEffect(() => {
    const controller = new AbortController()
    void request<National>(url, controller.signal).then(data => {
      if (!controller.signal.aborted) setNational({ version: revision, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setNational({ version: revision, error: error.message })
    })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (!tenantId) return
    const controller = new AbortController()
    void request<TenantStatus>(`${url}?${new URLSearchParams({ tenantId })}`, controller.signal).then(data => {
      if (!controller.signal.aborted) setScoped({ key: tenantKey, data })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setScoped({ key: tenantKey, error: error.message })
    })
    return () => controller.abort()
  }, [tenantId, tenantKey])

  const data = nationalResult?.data
  const tenant = tenantResult?.data
  const missing = data?.governorateCoverage.reduce((count, row) => count + row.delegations - row.documented, 0)
  return <Card><CardContent className="space-y-4 p-4 sm:p-6">
    <ModuleHeader id="sa-reference-quality" headingLevel={2} icon={ClipboardCheck} title="Qualité des référentiels"
      description="Couverture du socle national et suivi des données par enseigne."
      actions={<Button variant="outline" size="sm" disabled={!nationalResult} onClick={() => setRevision(value => value + 1)}>
        <RefreshCw className="h-4 w-4" aria-hidden /> Actualiser le relevé
      </Button>} />
    {!nationalResult && <p role="status" className="text-sm text-muted-foreground">Chargement du relevé…</p>}
    {nationalResult?.error && <p role="alert" className="text-sm text-destructive">{nationalResult.error}</p>}
    {data && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Délégations sans population" value={missing ?? 0} />
        <KpiCard label="Cités sans délégation reconnue" value={data.demography.orphanCites} />
        <KpiCard label="Stations hors découpage reconnu" value={data.unclassifiedStations.reduce((total, row) => total + row.count, 0)} />
      </div>
      <p className="text-sm text-muted-foreground">Codes ISO incohérents {data.demography.inconsistentCodes} · Délégations sans gouvernorat reconnu {data.demography.unknownGovernorates} · Cités sans population {data.demography.citesWithoutPopulation}</p>
      {data.demography.sources.length > 0 && <p className="text-sm text-muted-foreground">Sources déclarées pour les cités · {data.demography.sources.join(" · ")}</p>}
      <p className="text-sm text-muted-foreground">Découpage cartographique · {data.boundaries ? `${data.boundaries.source} · reçu le ${formatDate(data.boundaries.receivedOn)}` : "Aucun découpage actif"}</p>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Couverture par gouvernorat</summary>
        <Table>
          <TableHeader><TableRow><TableHead scope="col">Gouvernorat</TableHead><TableHead scope="col">Stations</TableHead><TableHead scope="col">Délégations avec population</TableHead></TableRow></TableHeader>
          <TableBody>{data.governorateCoverage.map(row => <TableRow key={row.name}><TableCell>{row.name}</TableCell><TableCell>{row.stations}</TableCell><TableCell>{row.documented} / {row.delegations}</TableCell></TableRow>)}</TableBody>
        </Table>
        {data.unclassifiedStations.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Libellés à vérifier · {data.unclassifiedStations.map(row => `${row.name} (${row.count})`).join(" · ")}</p>}
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border p-3"><h3 className="mb-2 text-sm font-semibold">Prix en vigueur</h3>
          {data.prices.length ? <ul className="text-sm text-muted-foreground">{data.prices.map(price => <li key={price.fuelType}>
            {fuelLabels[price.fuelType] ?? price.fuelType} · {formatDate(price.effectiveAt)} · {price.decreeNote?.trim() || "Référence non renseignée"}
          </li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun prix en vigueur enregistré.</p>}
          {data.scheduledPrices > 0 && <p className="mt-2 text-xs text-muted-foreground">Dates d’effet futures enregistrées · {data.scheduledPrices}</p>}
        </div>
        <div className="rounded-md border p-3"><h3 className="mb-2 text-sm font-semibold">Veille des avis</h3>
          <p className="text-sm text-muted-foreground">Dernière exécution enregistrée · {formatDate(data.lastWatch?.ranAt ?? null)}{data.lastWatch && (data.lastWatch.mode === "MANUAL" ? " · manuelle" : " · planifiée")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="sa-quality-tenant">Enseigne</Label>
        <select id="sa-quality-tenant" className="h-9 rounded-md border bg-background px-2" value={tenantId} onChange={event => setTenantId(event.target.value)}>
          <option value="">Sélectionner une enseigne</option>
          {data.tenants.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </select>
      </div>
      {tenantId && !tenantResult && <p role="status" className="text-sm text-muted-foreground">Chargement du suivi de l’enseigne…</p>}
      {tenantResult?.error && <p role="alert" className="text-sm text-destructive">{tenantResult.error}</p>}
      {tenant?.tenantId === tenantId && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Stations du socle" value={tenant.stations.count} />
          <KpiCard label="Stations sans vérificateur enregistré" value={tenant.stations.unverified} />
          <KpiCard label="Simulations Radar enregistrées" value={tenant.radar.count} />
        </div>
        <p className="text-sm text-muted-foreground">Dernière vérification de station · {formatDate(tenant.stations.verifiedAt)} · Dernière simulation Radar · {formatDate(tenant.radar.savedAt)} · Dernière activité journalisée · {formatDate(tenant.activityAt)}</p>
        <div className="grid gap-3 sm:grid-cols-2"><Distribution title="Candidatures de franchise" rows={tenant.candidates} /><Distribution title="Contrats de franchise" rows={tenant.franchise} /></div>
        {tenant.mismatches > 0 && <p role="status" className="text-sm text-destructive">{tenant.mismatches} contrat(s) de franchise avec un rattachement à vérifier.</p>}
      </>}
    </>}
  </CardContent></Card>
}
