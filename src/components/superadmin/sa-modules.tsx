"use client"

import { useCallback, useEffect, useState } from "react"
import { ArrowRight, Layers, LockKeyhole, Pencil, ScrollText } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { KpiCard } from "@/components/shell/kpi-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MATRIX_MODULES, type MatrixModule } from "@/lib/tenant/matrix-policy"
import { useAppStore } from "@/store/app-store"
import { SaConfirmDialog } from "./sa-confirm-dialog"

type Tenant = {
  id: string
  name: string
  contractStatus: string
  localDisabled: MatrixModule[]
  platformDisabled: MatrixModule[]
  version: number
}
type Row = { id: MatrixModule; label: string }
const rows: Row[] = MATRIX_MODULES.map(([id, label]) => ({ id, label }))
const adminTab: Partial<Record<MatrixModule, string>> = { radar: "radar", hubs: "hubs", media: "media", demography: "demo", traffic: "traffic", stations: "stations", shadow: "shadow", missions: "missions", reports: "report-programming" }

function AccessBadge({ row, tenant }: { row: Row; tenant: Tenant }) {
  if (row.id === "matrix") return <Badge variant="secondary">Garantie pour l’administrateur désigné</Badge>
  if (tenant.platformDisabled.includes(row.id)) return <Badge variant="destructive">Suspendu par la plateforme</Badge>
  if (tenant.localDisabled.includes(row.id)) return <Badge variant="secondary">Désactivé par l’enseigne</Badge>
  return <Badge variant="outline">Disponible selon la Matrice</Badge>
}

export function SaModules() {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const setNav = useAppStore(state => state.setNav)
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [selection, setSelection] = useState("")
  const [target, setTarget] = useState<Row | null>(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const tenant = tenants.find(entry => entry.id === selection)

  const reload = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    try {
      const response = await fetch("/api/super/modules", { signal })
      if (!response.ok) throw Error("Indisponible")
      const data: { tenants: Tenant[] } = await response.json()
      setTenants(data.tenants)
      setSelection(current => data.tenants.some(row => row.id === current) ? current : data.tenants[0]?.id ?? "")
      setError(false)
    } catch {
      if (!signal?.aborted) setError(true)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal)
    return () => controller.abort()
  }, [reload])

  async function save() {
    if (!target || !tenant) return
    setSaving(true)
    const disabled = !tenant.platformDisabled.includes(target.id)
    try {
      const response = await fetch("/api/super/modules", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, module: target.id, disabled, version: tenant.version }),
      })
      const data = await response.json()
      if (!response.ok) {
        if (response.status === 409) { setTarget(null); await reload() }
        throw Error(data.error ?? "Impossible de modifier l’accès.")
      }
      setTenants(current => current.map(row => row.id === tenant.id ? { ...row, ...data } : row))
      toast.success(disabled ? "Accès au module suspendu" : "Suspension plateforme levée")
      setTarget(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de modifier l’accès.")
    } finally { setSaving(false) }
  }

  const columns: DataViewColumn<Row>[] = [
    { key: "label", header: "Module", sortValue: row => row.label, render: row => <span className="text-sm font-semibold">{row.label}</span> },
    { key: "access", header: "Droits de l’enseigne", render: row => tenant && <AccessBadge row={row} tenant={tenant} /> },
    { key: "workspace", header: "Espace plateforme", render: row => {
      const tab = adminTab[row.id]
      return tab ? <Button variant="ghost" size="sm" onClick={() => setNav("superadmin", tab)}>
        Ouvrir <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only"> {row.label}</span>
      </Button> : null
    } },
    { key: "edit", header: "Modifier", align: "right", render: row => row.id !== "matrix" &&
      <Button variant="ghost" size="icon" disabled={!canWrite} onClick={() => setTarget(row)} aria-label={`Modifier l’accès à ${row.label}`}>
        <Pencil className="h-4 w-4" aria-hidden />
      </Button> },
  ]
  const isBlocked = !!target && tenant?.platformDisabled.includes(target.id)

  return (
    <section className="space-y-4" aria-labelledby="platform-modules-title">
      <ModuleHeader id="platform-modules-title" title="Modules du SaaS" icon={Layers}
        description="Consultez et pilotez le droit d’accès de chaque enseigne à ses modules."
        actions={<Button variant="outline" size="sm" onClick={() => setNav("superadmin", "citizen")}>Application automobiliste</Button>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Modules de la Matrice" value={rows.length} icon={Layers} />
        <KpiCard label="Suspensions plateforme" value={tenant ? tenant.platformDisabled.length : "—"} icon={LockKeyhole} />
        <KpiCard label="Désactivations par l’enseigne" value={tenant ? tenant.localDisabled.length : "—"} icon={ScrollText} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="module-tenant">Enseigne</Label>
        <Select value={selection} onValueChange={setSelection} disabled={saving || loading}>
          <SelectTrigger id="module-tenant" className="w-64"><SelectValue placeholder="Sélectionner une enseigne" /></SelectTrigger>
          <SelectContent>{tenants.map(entry => <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>)}</SelectContent>
        </Select>
        {tenant && <span className="text-sm text-muted-foreground">Contrat · {tenant.contractStatus}</span>}
        <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading || saving}>Actualiser</Button>
      </div>
      {error && <p role="status" className="text-sm text-destructive">Le registre des modules est indisponible.</p>}
      {loading && <p role="status" className="text-sm text-muted-foreground">Chargement des accès…</p>}
      {!loading && !error && !tenant && <p className="text-sm text-muted-foreground">Aucune enseigne cliente à afficher.</p>}
      {tenant && !error && <DataViews viewKey="sa-modules" rows={rows} columns={columns} rowKey={row => row.id} />}
      <SaConfirmDialog title={isBlocked ? "Lever la suspension plateforme ?" : "Suspendre l’accès à ce module ?"}
        description={isBlocked ? "Les réglages de l’enseigne et les profils de sa Matrice s’appliqueront à nouveau."
          : "Les comptes de l’enseigne perdront l’accès à ce module. L’action sera journalisée."}
        open={!!target} onOpenChange={open => { if (!open) setTarget(null) }} onConfirm={save} busy={saving}
        confirmLabel={isBlocked ? "Lever la suspension" : "Suspendre l’accès"} icon={LockKeyhole} tone={isBlocked ? "emerald" : "amber"}>
        <p className="text-sm font-medium">{tenant?.name} · {target?.label}</p>
      </SaConfirmDialog>
    </section>
  )
}
