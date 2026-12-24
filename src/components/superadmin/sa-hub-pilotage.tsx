"use client"

import { useEffect, useState } from "react"
import { Building2, RefreshCw } from "lucide-react"
import { ModuleHeader } from "@/components/shell/module-page"
import { KpiCard } from "@/components/shell/kpi-card"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { STUDY_STATES, type StudyState } from "@/lib/hub-studies"
import { fmtDate } from "./sa-shared"

type Tenant = { id: string; name: string }
type Summary = {
  tenantId: string
  studies: Record<StudyState, number>
  providers: { active: number; archived: number }
  updatedAt: string | null
  unreadable: number
}
type Payload = Summary | { tenants: Tenant[] }
const url = "/api/super/hub-pilotage"

export function SaHubPilotage() {
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [tenantId, setTenantId] = useState("")
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; snapshot?: Summary; error?: string } | null>(null)
  const key = `${tenantId}:${revision}`
  const shouldLoad = Boolean(tenantId || tenants === null)
  const loading = shouldLoad && result?.key !== key
  const current = result?.key === key ? result : null
  const snapshot = current?.snapshot?.tenantId === tenantId ? current.snapshot : undefined

  useEffect(() => {
    if (!shouldLoad) return
    const controller = new AbortController()
    const query = tenantId ? `?${new URLSearchParams({ tenantId })}` : ""
    void fetch(url + query, { signal: controller.signal }).then(async response => {
      const data = await response.json() as Payload & { error?: string }
      if (!response.ok) throw new Error(data.error ?? "Chargement du suivi impossible.")
      if (controller.signal.aborted) return
      if ("tenants" in data) {
        setTenants(data.tenants)
        setResult({ key })
      } else {
        setResult({ key, snapshot: data })
      }
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : "Chargement du suivi impossible." })
    })
    return () => controller.abort()
  }, [key, shouldLoad, tenantId])

  return <Card>
    <CardContent className="space-y-4 p-4 sm:p-6">
      <ModuleHeader id="sa-hub-pilotage" headingLevel={2} title="Suivi par enseigne" icon={Building2}
        description="Avancement des études d’implantation et état du registre des intervenants."
        actions={<Button variant="outline" size="sm" disabled={loading} onClick={() => {
          if (!tenantId) setTenants(null)
          setRevision(value => value + 1)
        }}><RefreshCw className="h-4 w-4" aria-hidden /> Actualiser le suivi</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="sa-hub-pilotage-tenant">Enseigne</Label>
        <select id="sa-hub-pilotage-tenant" className="h-9 rounded-md border bg-background px-2" value={tenantId}
          disabled={!tenants?.length} onChange={event => { setTenantId(event.target.value); setRevision(value => value + 1) }}>
          <option value="">Sélectionner une enseigne</option>
          {tenants?.map(tenant => <option value={tenant.id} key={tenant.id}>{tenant.name}</option>)}
        </select>
      </div>
      {tenants?.length === 0 && <p className="text-sm text-muted-foreground">Aucune enseigne sous contrat.</p>}
      {loading && <p role="status" className="text-sm text-muted-foreground">Chargement du suivi…</p>}
      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
      {snapshot && <>
        <h3 className="text-sm font-semibold">Études d’implantation</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Object.entries(STUDY_STATES).map(([state, label]) =>
            <KpiCard key={state} label={label} value={snapshot.studies[state as StudyState]} />)}
        </div>
        <h3 className="text-sm font-semibold">Intervenants</h3>
        <div className="grid grid-cols-2 gap-3">
          <KpiCard label="Actifs" value={snapshot.providers.active} />
          <KpiCard label="Archivés" value={snapshot.providers.archived} />
        </div>
        {!snapshot.updatedAt && <p className="text-sm text-muted-foreground">Aucune étude ni aucun intervenant enregistré.</p>}
        {snapshot.updatedAt && <p className="text-xs text-muted-foreground">Dernière mise à jour {fmtDate(snapshot.updatedAt)}</p>}
        {snapshot.unreadable > 0 && <p role="status" className="text-sm text-muted-foreground">{snapshot.unreadable} enregistrement(s) au format non reconnu.</p>}
      </>}
    </CardContent>
  </Card>
}
