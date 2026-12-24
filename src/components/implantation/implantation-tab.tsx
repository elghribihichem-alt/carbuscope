'use client'
import {ModuleHeader} from '@/components/shell/module-page'

// CarbuScope — Module A.x (T29, enrichi Task ID: 9) — onglet « Implantation » :
// le cockpit des décisions d'implantation pour Direction Expansion / Commerciale / Admin.
// 4 outils : zones blanches, isochrones 5/10/15 min, comparateur de gouvernorats,
// score de cannibalisation. Chargement unique des 3 endpoints, partagé via props.

import { useEffect, useMemo, useState } from "react"
import { Target } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton, TabSkeleton, ErrorState } from "@/components/shell/loading"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAppStore } from "@/store/app-store"
import type { BrandDTO, GovernoratRow, StationDTO } from "@/lib/types"
import { num } from "@/lib/chart"
import { computeGovStats, type ImplantationData } from "./implantation-shared"
import { ZonesBlanches } from "./zones-blanches"
import { Isochrones } from "./isochrones"
import { ComparateurGouvernorats } from "./comparateur-gouvernorats"
import { Cannibalisation } from "./cannibalisation"

export function ImplantationTab() {
  const brandSlug = useAppStore((s) => s.brandSlug)
  // T46 — sous-navigation pilotée par la sidebar (store) : nav.implantation ?? "zones"
  const setNav = useAppStore((s) => s.setNav)
  const section = useAppStore((s) => s.nav.implantation) ?? "zones"

  const [data, setData] = useState<ImplantationData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  // Chargement unique des 3 endpoints (abortable, retry par reloadKey).
  // setState uniquement dans les callbacks asynchrones — jamais synchrone dans l'effet.
  useEffect(() => {
    const ctrl = new AbortController()
    const get = async <T,>(path: string): Promise<T> => {
      const res = await fetch(path, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`${path} → ${res.status}`)
      return res.json() as Promise<T>
    }
    Promise.all([
      get<{ governorats: GovernoratRow[] }>("/api/governorats"),
      get<{ stations: StationDTO[]; total: number }>("/api/stations?limit=2200"),
      get<{ brands: BrandDTO[] }>("/api/brands"),
    ])
      .then(([g, s, b]) => {
        setData({ governorats: g.governorats, stations: s.stations, brands: b.brands })
        setError(null)
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return
        setError(e instanceof Error ? e.message : "Erreur inconnue")
      })
    return () => ctrl.abort()
  }, [reloadKey])

  const govStats = useMemo(() => (data ? computeGovStats(data) : null), [data])

  if (data === null && error === null) {
    return <TabSkeleton title="Chargement du module Implantation…" />
  }
  if (data === null) {
    return (
      <ErrorState
        message={`Impossible de charger le périmètre d'implantation (${error}).`}
        retry={() => setReloadKey((k) => k + 1)}
      />
    )
  }

  return (
    <div className="bb-module-page space-y-4">
      <ModuleHeader title="Implantation" category="Détecter, comparer, arbitrer" icon={Target} description="Zones blanches, isochrones, comparaison de marchés et risque de cannibalisation." actions={<>        <Badge variant="secondary" className="gap-1 tabular-nums">
          {num(data.governorats.length)} gouvernorats · {num(data.stations.length)} stations ·{" "}
          {num(data.brands.length)} enseignes
        </Badge></>}/>

      {/* Sous-navigation des 4 outils — T46 : portée par la sidebar verticale,
          plus de barre d'onglets horizontale ici. Radix Tabs fonctionne sans TabsList. */}
      <Tabs value={section} onValueChange={(v) => setNav("implantation", v)}>
        <TabsList className="bb-module-tablist" aria-label="Outils d’implantation">{[["zones","Zones blanches"],["isochrones","Isochrones"],["comparateur","Comparer les territoires"],["cannibalisation","Cannibalisation"]].map(([id,label])=><TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}</TabsList>
        <TabsContent value="zones" className="mt-4">
          {govStats ? (
            <ZonesBlanches result={govStats} />
          ) : (
            <Card><CardContent className="p-6"><Skeleton className="h-64 rounded-lg" /></CardContent></Card>
          )}
        </TabsContent>

        <TabsContent value="isochrones" className="mt-4">
          <Isochrones data={data} brandSlug={brandSlug} />
        </TabsContent>

        <TabsContent value="comparateur" className="mt-4">
          {govStats ? (
            <ComparateurGouvernorats result={govStats} brandSlug={brandSlug} />
          ) : (
            <Card><CardContent className="p-6"><Skeleton className="h-64 rounded-lg" /></CardContent></Card>
          )}
        </TabsContent>

        <TabsContent value="cannibalisation" className="mt-4">
          <Cannibalisation data={data} brandSlug={brandSlug} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
