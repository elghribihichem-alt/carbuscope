"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw, Route } from "lucide-react"
import { toast } from "sonner"
import { ModuleHeader } from "@/components/shell/module-page"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataViews, type DataViewColumn } from "@/components/ui/data-views"
import { nombre, type Comptage } from "@/lib/comptages-routiers"
import { NOM_GOUVERNORAT_DEFAUT } from "@/lib/territoire/gouvernorats"
import { useAppStore } from "@/store/app-store"
import { SaConfirmDialog } from "./sa-confirm-dialog"

type Enseigne = { id: string; name: string; active: boolean; version: number; fiches: number }
type Donnees = { enseignes: Enseigne[]; communs: Comptage[] }

/** Comptages communs, et option « comptages propres à l'enseigne ». Les chiffres privés ne sont jamais montrés ici : seul leur nombre l'est. */
export function SaTraffic() {
  const peutEcrire = useAppStore(s => s.session?.platformCanWrite === true)
  const [donnees, setDonnees] = useState<Donnees | null>(null), [erreur, setErreur] = useState(""), [charge, setCharge] = useState(true)
  const [cible, setCible] = useState<Enseigne | null>(null), [occupe, setOccupe] = useState(false)
  const lire = useCallback(async (signal?: AbortSignal) => {
    setCharge(true); setErreur("")
    try {
      const r = await fetch("/api/super/traffic", { cache: "no-store", signal }), d = await r.json()
      if (!r.ok) throw Error(d.error ?? "Trafic routier indisponible.")
      setDonnees(d)
    } catch (e) { if (!signal?.aborted) setErreur(e instanceof Error ? e.message : "Trafic routier indisponible.") } finally { if (!signal?.aborted) setCharge(false) }
  }, [])
  useEffect(() => { const c = new AbortController(); void lire(c.signal); return () => c.abort() }, [lire])

  async function basculer() {
    if (!cible) return
    setOccupe(true)
    try {
      const r = await fetch("/api/super/traffic", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantId: cible.id, active: !cible.active, version: cible.version }) })
      const d = await r.json().catch(() => null)
      if (!r.ok) { if (r.status === 409) { setCible(null); await lire() } throw Error(d?.error ?? "Réglage impossible.") }
      setDonnees(x => x && { ...x, enseignes: x.enseignes.map(e => e.id === cible.id ? { ...e, ...d } : e) })
      toast.success(cible.active ? "Saisie désactivée" : "Saisie activée"); setCible(null)
    } catch (e) { toast.error(e instanceof Error ? e.message : "Réglage impossible.") } finally { setOccupe(false) }
  }

  const enseignes: DataViewColumn<Enseigne>[] = [
    { key: "nom", header: "Enseigne", sortValue: e => e.name, render: e => <span className="font-semibold">{e.name}</span> },
    { key: "option", header: "Comptages propres", render: e => <Badge variant={e.active ? "outline" : "secondary"}>{e.active ? "Activés" : "Désactivés"}</Badge> },
    { key: "fiches", header: "Fiches saisies", sortValue: e => e.fiches, render: e => e.fiches },
    { key: "action", header: "Modifier", align: "right", render: e => <Button variant="outline" size="sm" disabled={!peutEcrire || charge} onClick={() => setCible(e)}>{e.active ? "Désactiver" : "Activer"}</Button> },
  ]
  const communs: DataViewColumn<Comptage>[] = [
    { key: "lieu", header: "Axe et lieu", sortValue: c => c.axe, render: c => <span className="font-semibold">{c.axe} · {c.lieu}</span> },
    { key: "gouvernorat", header: "Gouvernorat", render: c => NOM_GOUVERNORAT_DEFAUT.get(c.gouvernorat) ?? c.gouvernorat },
    { key: "vehicules", header: "Véhicules / jour", sortValue: c => c.vehicules, render: c => nombre(c.vehicules) },
    { key: "annee", header: "Année", render: c => c.annee },
    { key: "source", header: "Source", render: c => <span className="text-xs text-muted-foreground">{c.source}</span> },
  ]
  return <section className="space-y-4" aria-labelledby="sa-traffic-title">
    <ModuleHeader title="Trafic routier" id="sa-traffic-title" icon={Route} description="Comptages communs à toutes les enseignes, et droit de chaque enseigne à saisir les siens."
      actions={<Button variant="outline" size="sm" disabled={charge} onClick={() => void lire()}><RefreshCw className="h-4 w-4" aria-hidden /> Actualiser</Button>} />
    {erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
    {charge && !donnees && <p role="status" className="text-sm text-muted-foreground">Chargement…</p>}
    {donnees && <>
      <h2 className="text-base font-semibold">Saisie par les enseignes</h2>
      <p className="text-sm text-muted-foreground">Une enseigne voit ses comptages et ses hypothèses, elle seule, et en est responsable. Désactivée, la saisie s’arrête et ses fiches sont retirées de son écran, sans être effacées.{!peutEcrire && " Activez la 2FA pour modifier ce réglage."}</p>
      <DataViews viewKey="sa-traffic-enseignes" rows={donnees.enseignes} columns={enseignes} rowKey={e => e.id} emptyMessage="Aucune enseigne cliente." />
      <h2 className="text-base font-semibold">Comptages communs</h2>
      <DataViews viewKey="sa-traffic-communs" rows={donnees.communs} columns={communs} rowKey={c => c.id} emptyMessage="Aucun comptage commun." />
    </>}
    <SaConfirmDialog open={!!cible} onOpenChange={o => { if (!o && !occupe) setCible(null) }} onConfirm={basculer} busy={occupe} icon={Route} tone={cible?.active ? "amber" : "emerald"}
      title={cible?.active ? "Désactiver la saisie de comptages ?" : "Activer la saisie de comptages ?"} confirmLabel={cible?.active ? "Désactiver" : "Activer"}
      description={cible?.active ? "Ses comptages et hypothèses disparaissent de son écran. Ils sont gardés et reviendront à la réactivation." : "L’enseigne pourra ajouter ses comptages et ses hypothèses. Ses fiches déjà saisies reviendront."}>
      <p className="text-sm font-medium">{cible?.name}</p>
    </SaConfirmDialog>
  </section>
}
