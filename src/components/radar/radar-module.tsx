'use client'

// BLACK BARIL — six business views, shared navigation and fullscreen owner.
// Territorial exploration uses the tenant reference; the existing study tools
// keep their separate calculations and require their own methodology review.

import { BandeauDemonstration } from "@/components/demonstration/bandeau-demonstration"
import { useEffect, useRef, useState } from "react"
import type * as React from "react"
import { Calculator, FileSearch, Fuel, Gauge, Handshake, LayoutGrid, MapPinPlus, Maximize, Minimize } from "lucide-react"
import { useNomLieu } from "@/components/territoire/lieux"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useNetworkFullscreen } from "@/components/stations/network-fullscreen"
import styles from './radar.module.css'
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useI18n, type DictKey } from "@/lib/i18n"
import { useAppStore } from "@/store/app-store"
import { RadarZones, RADAR_ZONE_TOOLS } from "./radar-zones"
import { RadarScoring } from "./radar-scoring"
import { RadarFormats } from "./radar-formats"
import { RadarSimulations } from "./radar-simulations"
import { RadarFaisabilite } from "./radar-faisabilite"
import { RadarFranchise } from "./radar-franchise"
import { RadarStation } from "./radar-station"
import { RadarAlertsBanner, type ZoneAlertRow } from "./radar-alerts-banner"

/** Business views shared with the sidebar navigation. */
const RADAR_SUBTABS: ReadonlyArray<{ id: string; icon: React.ComponentType<{ className?: string }>; labelKey: DictKey }> = [
  { id: "zones", icon: MapPinPlus, labelKey: "sb.radar.zones" },
  { id: "station", icon: Fuel, labelKey: "sb.radar.station" },
  { id: "scoring", icon: Gauge, labelKey: "sb.radar.scoring" },
  { id: "formats", icon: LayoutGrid, labelKey: "sb.radar.formats" },
  { id: "faisabilite", icon: FileSearch, labelKey: "sb.radar.faisabilite" },
  { id: "simulations", icon: Calculator, labelKey: "sb.radar.simulations" },
  { id: "franchise", icon: Handshake, labelKey: "sb.radar.franchise" },
]

const SUB_IDS = new Set<string>([...RADAR_SUBTABS.map(s => s.id), ...RADAR_ZONE_TOOLS])

export function RadarModule({ brandSlug }: { brandSlug: string }) {
  const fullscreen = useNetworkFullscreen()
  const { t } = useI18n()
  const lieu = useNomLieu()
  const setNav = useAppStore(s => s.setNav)
  const raw = useAppStore(s => s.nav.radar) ?? "zones"
  // Handoff formats → simulations : JSON léger { gouvernorat, format } posé
  // dans nav.radarSim par le bouton « Simuler ce format » (volet formats) et
  // consommé à la MONTURE du volet simulations (Radix Tabs remonte le volet à
  // chaque activation — l'état initial du calculateur est donc pré-rempli).
  const simHandoff = useAppStore(s => s.nav.radarSim) ?? ""

  // ---- Alertes de zone (T54-B2) : passe de détection idempotente au montage
  // du module, bandeau discret + Sheet d'acquittement + toast au 1er
  // chargement si des alertes sont actives. setState uniquement dans les
  // callbacks asynchrones (pattern radar-zones). ----
  const [alerts, setAlerts] = useState<ZoneAlertRow[] | null>(null)
  const [alertsLoading, setAlertsLoading] = useState(true)
  const firstLoad = useRef(true)

  useEffect(() => {
    const ctrl = new AbortController()
    fetch("/api/radar/alerts", { signal: ctrl.signal })
      .then(async r => {
        if (!r.ok) throw new Error(`/api/radar/alerts → ${r.status}`)
        return (await r.json()) as { alerts: ZoneAlertRow[]; newCount: number }
      })
      .then(d => {
        setAlerts(d.alerts)
        setAlertsLoading(false)
        if (firstLoad.current) {
          firstLoad.current = false
          const unack = d.alerts.filter(a => !a.acknowledged).length
          const actives = d.newCount > 0 ? d.newCount : unack
          if (actives > 0) {
            toast(`Radar : ${actives} alerte${actives > 1 ? "s" : ""} de zone active${actives > 1 ? "s" : ""}`, {
              description: "Signaux conservés, à requalifier. La méthode de scoring est en revue.",
            })
          }
        }
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return
        setAlertsLoading(false)
      })
    return () => ctrl.abort()
  }, [])

  /** Acquitte / désacquitte une alerte (PATCH session) — retourne le succès. */
  const acknowledge = async (id: string, acknowledged: boolean): Promise<boolean> => {
    try {
      const r = await fetch("/api/radar/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, acknowledged }),
      })
      const body = (await r.json().catch(() => ({}))) as { alert?: ZoneAlertRow; error?: string }
      if (!r.ok || !body.alert) {
        toast.error(body.error ?? "Acquittement impossible — réessayez.")
        return false
      }
      const maj = body.alert
      setAlerts(prev => (prev ? prev.map(a => (a.id === id ? { ...a, ...maj } : a)) : prev))
      if (acknowledged) {
        toast.success("Alerte acquittée", { description: maj.message.replaceAll(maj.gouvernorat, lieu.gouv(maj.gouvernorat)) })
      } else {
        toast.info("Acquittement annulé", { description: `L'alerte ${lieu.gouv(maj.gouvernorat)} redevient active.` })
      }
      return true
    } catch {
      toast.error("Acquittement impossible — vérifiez votre connexion.")
      return false
    }
  }

  const unackCount = alerts?.filter(a => !a.acknowledged).length ?? null

  // nav.radar peut porter un id de volet (6) OU un id d'outil terrain du volet
  // « zones » (isochrones / comparateur / cannibalisation) : dans ce cas le
  // sous-onglet principal reste « zones » (2e niveau interne, cf. radar-zones).
  const activeSub = SUB_IDS.has(raw) ? raw : "zones"
  const mainTab = (RADAR_ZONE_TOOLS as readonly string[]).includes(activeSub) ? "zones" : activeSub

  return (
    <div className={`${styles.root} ${fullscreen.fullScreen ? styles.full : ''} ${fullscreen.fullScreen && mainTab === 'zones' && activeSub === 'zones' ? styles.fullMap : ''}`}>
      <header className={styles.header}>
        <div><h1>{t("sb.radar.title")}<span>·</span><small>Implantation de stations-service</small></h1>
          <p>Observer le réseau, examiner les potentiels et préparer les études d’implantation.</p></div>
        <Button variant="outline" size="sm" onClick={fullscreen.toggle}><Maximize className="size-4" />Plein écran</Button>
      </header>
      {fullscreen.fullScreen && <Button className={styles.exitFull} variant="ghost" size="icon" aria-label="Quitter le plein écran du Radar" onClick={fullscreen.toggle}><Minimize className="size-4" /></Button>}

      {/* ---- Bandeau discret des alertes de zone (T54-B2, tous volets) ---- */}
      <BandeauDemonstration jeux={['parc', 'pouvoirAchat', 'foncier', 'trafic', 'projets']} />
      <div className={styles.alerts}><RadarAlertsBanner alerts={alerts} loading={alertsLoading} onAcknowledge={acknowledge} /></div>

      {/* ---- 6 sous-onglets (pilotés par nav.radar, synchronisés sidebar) ---- */}
      <Tabs value={mainTab} onValueChange={v => setNav("radar", v)} className={`bb-module-tabs ${styles.tabs}`}>
        <TabsList aria-label="Volets Opportunity Radar" className="bb-module-tablist">
          {RADAR_SUBTABS.map(st => (
            <TabsTrigger
              key={st.id}
              value={st.id}
              className="min-w-0 gap-1.5 px-2 py-2 text-xs sm:text-[13px]"
            >
              <st.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{t(st.labelKey)}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Volet 1 — Zones blanches : fusion réelle de l'ex-module Implantation. */}
        <TabsContent value="zones" className="mt-0 space-y-4">
          <RadarZones brandSlug={brandSlug} />
        </TabsContent>

        {/* Volet 2 — Scoring d'opportunités (T54-B2) : moteur 5 critères,
            Top 50 délégations, simulation de poids locale. */}
        <TabsContent value="scoring" className="mt-0 space-y-4">
          <RadarScoring key={brandSlug} alertCount={unackCount} />
        </TabsContent>
        {/* Volet 3 — Formats recommandés (T54-B3a) : classement des 5 formats
            réels par gouvernorat (adéquation + justifications + comparateur). */}
        <TabsContent value="formats" className="mt-0 space-y-4">
          <RadarFormats />
        </TabsContent>
        <TabsContent value="faisabilite" className="mt-0 space-y-4">
          <RadarFaisabilite />
        </TabsContent>
        <TabsContent value="simulations" className="mt-0 space-y-4">
          <RadarSimulations prefill={simHandoff} />
        </TabsContent>
        {/* Simulateur de station : moteur « fiche d'un point », lecture station (cannibalisation, pression, hubs réels). */}
        <TabsContent value="station" className="mt-0 space-y-4">
          <RadarStation />
        </TabsContent>
        <TabsContent value="franchise" className="mt-0 space-y-4">
          <RadarFranchise brandSlug={brandSlug} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
