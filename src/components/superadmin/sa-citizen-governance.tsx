"use client"

import { useEffect, useState } from "react"
import { Pencil, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAppStore } from "@/store/app-store"

type Row = {
  id: string; label: string; subject: string; comment: string; createdAt: string
  restricted: boolean; actionable: boolean; version: number; brandSlug: string | null
}
type Data = { rows: Row[]; pageCount: number; brands: { slug: string; name: string }[] }
const date = new Intl.DateTimeFormat("fr-TN", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })

export function SaCitizenGovernance({ resource }: { resource: "reviews" | "profiles" }) {
  const canWrite = useAppStore(state => state.session?.platformCanWrite === true)
  const review = resource === "reviews"
  const [brand, setBrand] = useState("")
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  const [restricted, setRestricted] = useState(false)
  const [data, setData] = useState<Data | null>(null)
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [target, setTarget] = useState<Row | null>(null)
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    const params = new URLSearchParams({ resource, restricted: String(restricted), page: String(page) })
    if (brand) params.set("brand", brand)
    if (term) params.set("search", term)
    void fetch(`/api/super/citizen/governance?${params}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error("Chargement impossible")
        return response.json() as Promise<Data>
      })
      .then(result => {
        if (controller.signal.aborted) return
        if (page > result.pageCount) setPage(result.pageCount)
        else setData(result)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [resource, brand, term, restricted, page, reload])

  function action(row: Row) {
    return review ? (row.restricted ? "Rétablir l’avis" : "Masquer l’avis")
      : (row.restricted ? "Rétablir les contributions" : "Suspendre les contributions")
  }

  async function save() {
    if (!target || reason.trim().length < 5) return
    setSaving(true)
    const state = review ? { brandSlug: target.brandSlug, hidden: !target.restricted } : { suspended: !target.restricted }
    try {
      const response = await fetch("/api/super/citizen/governance", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource, id: target.id, version: target.version, reason: reason.trim(), ...state }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok || response.status === 409 || response.status === 404) {
        setTarget(null)
        setReload(value => value + 1)
      }
      if (!response.ok) throw Error(result?.error ?? "La décision n’a pas été enregistrée.")
      toast.success("Décision enregistrée dans le journal")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La décision n’a pas été enregistrée.")
    } finally { setSaving(false) }
  }

  const columns: DataViewColumn<Row>[] = [
    { key: "label", header: review ? "Station" : "Profil", sortValue: row => row.label,
      render: row => <div><p className="font-semibold">{row.label}</p><p className="break-all text-xs text-muted-foreground">{row.subject}</p></div> },
    { key: "comment", header: review ? "Commentaire" : "Contributions",
      render: row => <p className="max-w-lg whitespace-pre-wrap break-words text-sm">{review ? row.comment || "—" : row.comment}</p> },
    { key: "createdAt", header: review ? "Reçu le" : "Créé le", sortValue: row => row.createdAt,
      render: row => date.format(new Date(row.createdAt)) },
    { key: "action", header: "Modifier", render: row => row.actionable
      ? <Button size="sm" variant="outline" disabled={!canWrite || loading} onClick={() => { setTarget(row); setReason("") }}>
        <Pencil className="h-4 w-4" aria-hidden /> {action(row)}
      </Button> : <span className="text-xs text-muted-foreground">Expiré ou déconnecté</span> },
  ]

  return <section className="space-y-4" aria-label={review ? "Modération des avis" : "Modération des profils"}>
    <div className="flex flex-wrap items-end gap-3">
      {review ? <label className="space-y-1 text-sm">
        <span className="block">Enseigne</span>
        <select className="h-9 rounded-md border bg-background px-2" value={brand} onChange={event => { setBrand(event.target.value); setPage(1) }}>
          <option value="">Toutes les enseignes</option>
          {data?.brands.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
        </select>
      </label> : <form className="flex flex-wrap items-end gap-1" onSubmit={event => { event.preventDefault(); setTerm(search.trim()); setPage(1) }}>
        <label className="space-y-1 text-sm"><span className="block">Pseudonyme ou référence</span>
          <Input value={search} maxLength={120} onChange={event => setSearch(event.target.value)} />
        </label>
        <Button variant="outline" size="sm" type="submit">Rechercher</Button>
      </form>}
      <div role="group" aria-label="Filtrer par état" className="flex gap-1">
        {[false, true].map(value => <Button key={String(value)} size="sm" aria-pressed={restricted === value}
          variant={restricted === value ? "default" : "outline"} onClick={() => { setRestricted(value); setPage(1) }}>
          {review ? (value ? "Masqués" : "Publiés") : (value ? "Suspendus" : "Autres profils")}
        </Button>)}
      </div>
      <Button variant="outline" size="sm" className="ml-auto" disabled={loading} onClick={() => setReload(value => value + 1)}>
        <RefreshCw aria-hidden className="h-4 w-4" /> Actualiser
      </Button>
    </div>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Chargement…</p>
      : error ? <p role="status" className="text-sm text-destructive">Impossible de charger le registre.</p>
      : data && <>
        <DataViews rows={data.rows} rowKey={row => row.id} columns={columns} viewKey={`sa-citizen-${resource}`} emptyMessage={review ? "Aucun avis dans ce périmètre." : "Aucun profil dans ce périmètre."} />
        {data.pageCount > 1 && <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédente</Button>
          <span className="text-xs text-muted-foreground">Page {page} sur {data.pageCount}</span>
          <Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => setPage(page + 1)}>Suivante</Button>
        </div>}
      </>}
    <Dialog open={!!target} onOpenChange={open => { if (!open && !saving) setTarget(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target && action(target)}</DialogTitle>
          <DialogDescription>{target?.label} · {review ? "La note de la station sera recalculée." : "L’historique du profil restera consultable."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="citizen-governance-reason">Motif de la décision</Label>
          <Textarea id="citizen-governance-reason" value={reason} maxLength={300} rows={4} onChange={event => setReason(event.target.value)} disabled={saving} />
          <p className="text-xs text-muted-foreground">5 à 300 caractères. Motif conservé dans le journal.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setTarget(null)} disabled={saving}>Annuler</Button>
          <Button onClick={() => void save()} disabled={saving || reason.trim().length < 5}>Enregistrer la décision</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
