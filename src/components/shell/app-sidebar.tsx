'use client'

// CarbuScope — T46 : Sidebar verticale « menus & sous-menus en accordéon ».
// Remplace les barres d'onglets horizontales (TabNav de l'observatoire +
// navigations internes des modules Portail / Shadow / Super Admin /
// Back-office). L'en-tête reste figé en haut de page ; la sidebar se colle
// sous lui, défile indépendamment et se replie en rail d'icônes.
// Mobile : panneau Sheet (déclenché par le bouton menu de l'en-tête).

import * as React from "react"
import { useEffect, useMemo, useState } from "react"
import {
  LayoutDashboard, Map, Fuel, Banknote, Radar, Crosshair, Target, Calculator, Users, FileText,
  Settings, Lock, Star, Store, PlugZap, Footprints,
  ClipboardList, BarChart3, TriangleAlert, Trophy, CalendarDays, Globe, MapPin,
  Route, Plus, List, RefreshCw, CircleCheck, Camera, TrendingDown, Landmark, Scale, TrendingUp,
  SlidersHorizontal, Building2, CalendarRange, Share2, KeyRound, Ruler, Tags, Bell,
  FileSignature, Layers, Receipt, UsersRound, Bot, MapPinned, ScrollText, Database, TimerReset,
  UserCog, ShieldAlert, ShieldCheck, History, Tag, Gift, UserRound, GitCompare, LogIn, Home, ChevronRight,
  PanelLeftClose, PanelLeftOpen, Search, LineChart, Building, Smartphone, ClipboardCheck,
  Crown, Ghost, Wrench, Megaphone, Bus, Activity,
} from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useAppStore, TAB_ACCESS, SHADOW_MODULE_ROLES, PLATFORM_MODULE_ROLES, RADAR_MODULE_ROLES, HUBS_MODULE_ROLES, MEDIA_MODULE_ROLES, type Mode, type Tab } from "@/store/app-store"
import { useI18n, type DictKey } from "@/lib/i18n"
import { DEMO_ACCOUNTS_MAP } from "@/lib/demo-accounts"
import { CALC_DEFS } from "@/components/calculators/calc-shared"
import { CarbuscopeLogo } from "./carbuscope-logo"
import {BlackBarilBrand} from "./workspace-controls"
import {allows,navigationModule,type MatrixModule} from '@/lib/tenant/matrix-policy'

// ---------------------------------------------------------------------------
// Types du menu
// ---------------------------------------------------------------------------

type IconType = React.ComponentType<{ className?: string }>

interface NavChild {
  id: string
  icon: IconType
  label: string
  onSelect: () => void
  active: boolean
}

interface NavItem {
  id: string
  icon: IconType
  label: string
  onSelect: () => void
  active: boolean
  locked?: boolean
  /** Badge numérique (ex. file de modération, missions ouvertes). */
  badge?: number | null
  badgeTone?: "danger" | "accent"
  /** Sous-menu en accordéon : clé du store nav + enfants. */
  children?: NavChild[]
}

interface NavGroup {
  id: string
  label: string
  items: NavItem[]
  /** T54 — module portail enseigne : icône + accent du groupe (optionnel,
   *  les groupes historiques n'en portent pas — rendu strictement inchangé). */
  icon?: IconType
  accent?: "amber" | "terra"
}

interface MenuModel {
  flat?: boolean
  title: string
  icon: IconType
  groups: NavGroup[]
}

/** Défauts de sous-navigation (contrat partagé avec les vues : nav[key] ?? défaut). */
export const NAV_DEFAULTS: Record<string, string> = {
  /** T50 — module actif de l'espace enseigne fusionné. */
  espace: "observatoire",
  portail: "dashboard",
  "portal-terrain": "missions",
  shadow: "overview",
  "shadow-overview": "kpis",
  "shadow-cartography": "national",
  "shadow-recensement": "nouveau",
  "shadow-impact": "station",
  "shadow-reports": "monthly",
  "shadow-settings": "access",
  superadmin: "overview",
  backoffice: "moderation",
  implantation: "zones",
  // T54 — sous-navigation des 2 nouveaux modules du Portail enseigne.
  radar: "zones",
  hubs: "carte",
  calculators: "trafic",
  mobile: "map",
  agents: "agent-login",
}

// ---------------------------------------------------------------------------
// Construction du menu selon le mode produit
// ---------------------------------------------------------------------------

function useMenu(mode: Mode): MenuModel {
  const session=useAppStore(s=>s.session)
  const { t } = useI18n()
  const tab = useAppStore(s => s.tab)
  const role = useAppStore(s => s.role)
  const userId = useAppStore(s => s.userId)
  const nav = useAppStore(s => s.nav)
  const setTab = useAppStore(s => s.setTab)
  const setMode = useAppStore(s => s.setMode)
  const setNav = useAppStore(s => s.setNav)
  const setMobileNavOpen = useAppStore(s => s.setMobileNavOpen)

  const closeMobile = React.useCallback(() => setMobileNavOpen(false), [setMobileNavOpen])
  const cur = React.useCallback((key: string) => nav[key] ?? NAV_DEFAULTS[key] ?? "", [nav])

  // Onglet Démographie conditionnel (T37) : visible si le compte démo connecté
  // dispose d'un accès démographie (sonde /api/demographie/acces).
  // L'accès n'est écrit que dans les callbacks asynchrones (règle
  // react-hooks/set-state-in-effect) ; l'absence d'e-mail dérive `false`.
  const email = userId ? DEMO_ACCOUNTS_MAP[userId]?.email ?? null : null
  const [demographieAccess, setDemographieAccess] = useState(false)
  useEffect(() => {
    if (!email) return
    let alive = true
    fetch(`/api/demographie/acces?email=${encodeURIComponent(email)}`)
      .then(r => r.json())
      .then(j => { if (alive) setDemographieAccess(Boolean(j?.access)) })
      .catch(() => {})
    return () => { alive = false }
  }, [email])
  const hasDemographie = email !== null && demographieAccess

  // Badges du back-office (file de modération + missions ouvertes) — écrits
  // uniquement dans les callbacks asynchrones ; hors mode back-office les
  // badges ne sont simplement pas rendus par le menu.
  const [boPending, setBoPending] = useState<number | null>(null)
  const [boMissions, setBoMissions] = useState<number | null>(null)
  useEffect(() => {
    // T50 : les badges back-office sont chargés dès l'espace enseigne (le
    // groupe G7 y est rendu), plus seulement dans l'ancien mode back-office.
    if (mode !== "portail") return
    let alive = true
    fetch("/api/contributions?status=PENDING&limit=50")
      .then(r => r.json())
      .then(j => { if (alive) setBoPending((j.contributions ?? []).length) })
      .catch(() => {})
    fetch("/api/missions")
      .then(r => r.json())
      .then(j => {
        if (!alive) return
        setBoMissions((j.missions ?? []).filter((m: { status: string }) => m.status === "PLANIFIEE" || m.status === "EN_COURS").length)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [mode])

  return useMemo(() => {
    // -- helpers -------------------------------------------------------------
    const leaf = (
      id: string, icon: IconType, label: string,
      active: boolean, onSelect: () => void, extra?: Partial<NavItem>,
    ): NavItem => ({ id, icon, label, active, onSelect, ...extra })

    // Une entrée par module ; les volets sont accessibles dans les pages.
    if (mode === "portail") {
      const can=(module:MatrixModule)=>session?.role==='SUPER_ADMIN'||allows(session?.matrix,module)
      const espace = cur("espace")
      const obsTab = (tb: Tab, icon: IconType, labelKey: DictKey): NavItem =>
        leaf(tb, icon, t(labelKey), (espace === "observatoire" && (tab === tb || tb === "stations" && tab === "map") || espace === "portail" && (tb === "stations" || tb === "dashboard") && cur("portail") === tb), () => { setNav("espace", "observatoire"); setTab(tb); closeMobile() }, {locked: !TAB_ACCESS[tb].includes(role)})
      const pTab = (id: string, icon: IconType, label: string): NavItem =>
        leaf(id, icon, label, espace === "portail" && cur("portail") === id, () => {setNav("espace", "portail"); setNav("portail", id); closeMobile()})
      const groups: NavGroup[] = [
        {id:"f-pilotage",label:"Pilotage",icon:LayoutDashboard,items:[
          obsTab("dashboard",LayoutDashboard,"rm.tabs.dashboard"),
          obsTab("reports",FileText,"rm.tabs.reports"),
          obsTab("calculators",Calculator,"rm.tabs.calculators"),
          ...(hasDemographie && email ? [obsTab("demographie",Users,"rm.tabs.demographie")] : []),
        ]},
        {id:"f-reseau",label:"Réseau et expérience client",icon:Fuel,items:[
          obsTab("stations",Fuel,"rm.tabs.stations"),
          obsTab("competition",Crosshair,"rm.tabs.competition"),
          obsTab("traffic",Route,"rm.tabs.traffic"),
        ]},
        {id:"f-territoires",label:"Territoires et développement",icon:MapPinned,items:[
          pTab('louages',Bus,'Flux de louages'),
          ...((session?.matrix?can('radar'):RADAR_MODULE_ROLES.includes(role))?[pTab("radar",Radar,t("sb.radar.title"))]:[]),
          ...((session?.matrix?can('shadow'):SHADOW_MODULE_ROLES.includes(role))?[leaf("shadow",Ghost,"Shadow Market",espace==="shadow",()=>{setNav("espace","shadow")})]:[]),
          ...((session?.matrix?can('hubs'):HUBS_MODULE_ROLES.includes(role))?[pTab("hubs",Wrench,t("sb.hubs.title"))]:[]),
        ]},
        {id:"f-terrain",label:"Terrain et retours clients",icon:Footprints,items:[
          pTab("terrain",ClipboardList,t("sb.terrain.missions")),
          leaf("agents",Smartphone,t("sb.terrain.app"),espace==="agents",()=>{setNav("espace","agents");closeMobile()}),
          ...(session?.spaces.includes('mobile')?[leaf('public-mobile',UsersRound,'Application grand public',false,()=>{setMode('mobile');closeMobile()})]:[]),
          leaf('intelligence',Bell,'Veille & réputation',espace==='observatoire'&&tab==='veille'||espace==='portail'&&['reviews','intelligence'].includes(cur('portail')),()=>{setNav('espace','portail');setNav('portail','intelligence');closeMobile()}),
        ]},
        {id:"f-marketing",label:"Marketing et communication",icon:Megaphone,items:[
          ...((session?.matrix?can('media'):MEDIA_MODULE_ROLES.includes(role))?[pTab("media",Megaphone,"Affichage urbain")]:[]),
        ]},
        {id:"f-administration",label:"Administration",icon:Settings,items:[
          pTab('matrix',ShieldCheck,'Matrice'),
          pTab("api",PlugZap,"Données et intégrations"),
          ...((session?.matrix?can('integrations'):PLATFORM_MODULE_ROLES.includes(role))?[leaf("data-quality",Database,"Qualité des données",espace==="backoffice",()=>{setNav("espace","backoffice");closeMobile()},{badge:boPending,badgeTone:"danger"})]:[]),
          obsTab("settings",Settings,"rm.tabs.settings"),
          pTab('lieux',MapPinned,'Noms des lieux'),
          pTab('history',History,'Historiques'),
        ]},
      ]
      const permitted=groups.map(group=>({...group,items:group.items.filter(item=>item.id==='intelligence'?(can('reviews')||can('watch')):item.id==='public-mobile'?session?.spaces.includes('mobile'):item.id==='api'?(can('integrations')||can('prices')||can('stations')):can(navigationModule(item.id==='shadow'?'shadow':item.id==='agents'?'agents':item.id==='data-quality'?'backoffice':'portail',item.id,item.id))).map(item=>({...item,locked:false}))})).filter(group=>group.items.length>0)
      return {title:t("chrome.modePortail"),icon:Building,groups:permitted,flat:true}
    }

    // -- SUPER ADMIN ------------------------------------------------------------
    if (mode === "superadmin") {
      const saItem = (id: string, icon: IconType, label: string): NavItem =>
        leaf(id, icon, label, cur("superadmin") === id, () => { setNav("superadmin", id); closeMobile() })
      return {
        title: t("chrome.modeSuperadmin"),
        icon: Crown,
        groups: [{
          id: "superadmin", label: t("sb.groups.saas"), items: [
            saItem("overview", LayoutDashboard, t("sb.sa.overview")),
            saItem("contracts", FileSignature, t("sb.sa.contracts")),
            saItem("plans", Layers, t("sb.sa.plans")),
            saItem("invoices", Receipt, t("sb.sa.invoices")),
            saItem("users", UsersRound, t("sb.sa.users")),
          ],
        }, {
          id: "platform-ops", label: t("sb.groups.platformOperations"), items: [
            saItem("supervision", Activity, t("sb.sa.supervision")),
            saItem("audit", ScrollText, t("sb.sa.audit")),
          ],
        }, {
          id: "platform-reference", label: t("sb.groups.platformReference"), items: [
            saItem("modules", Layers, t("sb.sa.moduleRegistry")),
            saItem("citizen", Smartphone, t("sb.sa.citizen")),
            saItem("stations", Fuel, t("sb.sa.stationNetwork")),
            saItem("traffic", Route, t("sb.sa.traffic")),
            saItem("shadow", Ghost, t("sb.sa.shadowPublication")),
            saItem("missions", ClipboardList, t("sb.sa.missions")),
            saItem("report-programming", CalendarDays, t("sb.sa.reportProgramming")),
            saItem("demo", BarChart3, t("sb.sa.demo")),
            saItem("radar", Radar, t("sb.sa.radar")),
            saItem("hubs", Wrench, t("sb.sa.hubs")),
            saItem("media", Megaphone, t("sb.sa.media")),
            saItem("ai", Bot, t("sb.sa.ai")),
            saItem("carto", MapPinned, t("sb.sa.carto")),
          ],
        }],
      }
    }

    // -- MOBILE B2C (aperçu téléphone) ------------------------------------------
    if (mode === "mobile") {
      const mItem = (id: string, icon: IconType, label: string): NavItem =>
        leaf(id, icon, label, cur("mobile") === id, () => { setNav("mobile", id); closeMobile() })
      return {
        title: t("chrome.modeMobile"),
        icon: Smartphone,
        groups: [{
          id: "mobile", label: t("sb.mobile.title"), items: [
            mItem("map", Map, "Explorer"),
            mItem("favoris", Search, "Favoris"),
            mItem("contributions", ClipboardCheck, "Mes contributions"),
            mItem("profil", UserRound, "Mon espace"),
          ],
        }],
      }
    }

    // Repli défensif (union exhaustive : portail | mobile | superadmin) —
    // rend un menu vide plutôt qu'un crash si un mode inconnu apparaissait.
    return { title: t("chrome.modePortail"), icon: Building, groups: [] }
  }, [mode, tab, role, nav, hasDemographie, email, boPending, boMissions, t, setTab, setMode, setNav, closeMobile, cur,session])
}

// ---------------------------------------------------------------------------
// Rangée de menu (feuille ou accordéon) — version dépliée
// ---------------------------------------------------------------------------

function NavRow({
  item, open, onToggleOpen, dir,
}: {
  item: NavItem
  open: boolean
  onToggleOpen: () => void
  dir: string
}) {
  const { t } = useI18n()
  const hasChildren = (item.children?.length ?? 0) > 0

  const btn = (
    <button
      type="button"
      onClick={() => {
        if (item.locked) return
        item.onSelect()
        if (hasChildren) onToggleOpen()
      }}
      disabled={item.locked}
      aria-current={item.active ? "page" : undefined}
      aria-expanded={hasChildren ? open : undefined}
      className={cn(
        "group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
        item.locked
          ? "cursor-not-allowed text-[var(--c-ink-ghost)]"
          : item.active
            ? "bg-[var(--c-brown)] text-[var(--primary-foreground)] shadow-sm"
            : "text-[var(--c-ink)] hover:bg-[var(--c-tint)]",
      )}
    >
      <item.icon className="h-[17px] w-[17px] shrink-0" aria-hidden />{item.locked && <Lock className="h-3 w-3 shrink-0" aria-hidden/>}
      <span className="min-w-0 flex-1 truncate text-start">{item.label}</span>
      {item.badge != null && item.badge > 0 && (
        <span
          className={cn(
            "flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
            item.badgeTone === "danger"
              ? "bg-[var(--c-terra)] text-white"
              : "bg-[var(--c-amber)]/25 text-[var(--c-amber)]",
            item.active && "ring-1 ring-white/40",
          )}
        >
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      )}
      {hasChildren && (
        <ChevronRight
          className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200"
          style={{ transform: open ? "rotate(90deg)" : dir === "rtl" ? "rotate(180deg)" : "rotate(0deg)" }}
          aria-hidden
        />
      )}
    </button>
  )

  return (
    <li>
      {item.locked ? (
        <Tooltip>
          <TooltipTrigger asChild>{btn}</TooltipTrigger>
          <TooltipContent side="right">
            <p>{t("sb.lockedHint")}</p>
            <p className="text-[11px] text-muted-foreground">{t("sb.lockedChange")}</p>
          </TooltipContent>
        </Tooltip>
      ) : btn}
      {hasChildren && (
        <div className="bb-collapse" data-open={open ? "true" : "false"} inert={!open || undefined}>
          <div>
            <ul className="mx-3 my-1 space-y-0.5 border-s border-[var(--c-line)] ps-2">
              {item.children!.map(child => (
                <li key={child.id}>
                  <button
                    type="button"
                    onClick={child.onSelect}
                    disabled={item.locked}
                    aria-current={child.active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                      item.locked
                        ? "cursor-not-allowed text-[var(--c-ink-ghost)]"
                        : child.active
                          ? "bg-[var(--c-brown)]/12 font-semibold text-[var(--c-brown)]"
                          : "text-[var(--c-ink-muted)] hover:bg-[var(--c-tint)] hover:text-[var(--c-ink)]",
                    )}
                  >
                    <child.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 truncate text-start">{child.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  )
}

// ---------------------------------------------------------------------------
// Contenu de navigation (desktop déplié + Sheet mobile partagent ce rendu)
// ---------------------------------------------------------------------------

function SidebarGroups({
  menu, openMap, onToggleOpen, dir,
}: {
  menu: MenuModel
  openMap: Record<string, boolean>
  onToggleOpen: (id: string) => void
  dir: string
}) {
  const instanceId = React.useId()
  return <>{menu.groups.map(group => {
    if(menu.flat&&group.id!=='f-administration')return <div className="bb-nav-flat-group" key={group.id}><ul>{group.items.map(item=><NavRow key={item.id} item={item} open={openMap[item.id]??item.active} onToggleOpen={()=>onToggleOpen(item.id)} dir={dir}/>)}</ul></div>
    const active = group.items.some(item => item.active)
    const open = openMap[group.id] ?? active
    const panelId = instanceId + group.id
    const Icon = group.icon ?? Layers
    return <div key={group.id} className={cn('bb-nav-group',group.id==='f-administration'&&'bb-nav-administration')}>
      <button type="button" className="bb-nav-group-trigger" aria-expanded={open} aria-controls={panelId} onClick={()=>onToggleOpen(group.id)}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden/><span>{group.label}</span>
        <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 transition-transform",open && "rotate-90")} aria-hidden/>
      </button>
      <div id={panelId} className="bb-collapse" data-open={open?"true":"false"} inert={!open || undefined}>
        <div>
          <ul className="space-y-0.5 pb-2">{group.items.map(item=><NavRow key={item.id} item={item} open={openMap[item.id]??item.active} onToggleOpen={()=>onToggleOpen(item.id)} dir={dir}/>)}</ul>
        </div>
      </div>
    </div>
  })}</>
}

export function AppSidebar({ mode }: { mode: Mode }) {
  const { t, dir } = useI18n()
  const menu = useMenu(mode)
  const collapsed = useAppStore(s => s.sidebarCollapsed)
  const setSidebarCollapsed = useAppStore(s => s.setSidebarCollapsed)
  const mobileNavOpen = useAppStore(s => s.mobileNavOpen)
  const setMobileNavOpen = useAppStore(s => s.setMobileNavOpen)
  const setNav = useAppStore(s => s.setNav)

  // Accordéon : ouvert si contient l'élément actif, sauf fermeture manuelle.
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})
  const toggleOpen = (id: string) => {
    setOpenMap(m => {
      const current = m[id] ?? (menu.groups.find(g=>g.id===id)?.items.some(i=>i.active) ?? menu.groups.flatMap(g=>g.items).find(i=>i.id===id)?.active ?? false)
      return { ...m, [id]: !current }
    })
  }

  // Raccourci clavier Ctrl/Cmd + B : replie/déplie la sidebar (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        setSidebarCollapsed(!collapsed)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [collapsed, setSidebarCollapsed])

  // Les aperçus mobiles (maquette téléphone + colonnes marketing) gardent de
  // la place : leur sidebar n'apparaît qu'à partir de xl. T50 : l'aperçu
  // agents terrain vit dans l'espace enseigne (nav.espace === "agents").
  const espaceAgents = useAppStore(s => (s.nav.espace ?? NAV_DEFAULTS.espace) === "agents")
  const isPreviewMode = mode === "mobile" || (mode === "portail" && espaceAgents)
  const desktopVisibility = isPreviewMode ? "xl:flex" : "md:flex"

  const ModeIcon = menu.icon

  // Rail replié : aplatissement des groupes en pile d'icônes + séparateurs.
  // T54-A2B1 : clé React préfixée par l'id du groupe — les ids d'items se
  // répètent d'un groupe à l'autre ("dashboard" G1/G3, "stations" G2/G3,
  // "agents" G4/G7, "reports"/"settings" G6/G8…), ce qui levait 5 erreurs
  // console « two children with the same key » au repliement (préexistant).
  const flatItems = menu.groups.flatMap(g => menu.flat&&g.id==='f-administration'
    ? [{groupId:g.id,item:{id:g.id,icon:Settings,label:g.label,active:g.items.some(i=>i.active),onSelect:()=>{setSidebarCollapsed(false);setOpenMap(m=>({...m,[g.id]:true}))}}} as {groupId:string;item:NavItem}]
    : g.items.map(item => ({ item, groupId: g.id })))

  const railSelect = (item: NavItem) => {
    if (item.locked) return
    // Déplie la sidebar et ouvre l'accordéon du parent avant de naviguer.
    if (item.children?.length) {
      setSidebarCollapsed(false)
      setOpenMap(m => ({ ...m, [item.id]: true }))
    }
    item.onSelect()
  }

  return (
    <>
      {/* ---------- Desktop : colonne sticky sous l'en-tête ---------- */}
      <aside
        className={cn(
          "bb-sidebar sticky top-[var(--cs-header-h,57px)] hidden shrink-0 flex-col self-start border-e border-[var(--c-line)] bg-[var(--c-paper)] transition-[width] duration-200",
          desktopVisibility,
          collapsed ? "w-16" : "w-[264px]",
        )}
        style={{ height: "calc(100dvh - var(--cs-header-h, 57px))" }}
        aria-label={`${menu.title} — ${t("sb.title")}`}
      >
        {collapsed ? (
          <>
            <div className="flex flex-col items-center justify-center gap-3 pt-4"><BlackBarilBrand compact/>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label={t("sb.expand")}
                title={t("sb.expand")}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--c-ink-muted)] transition-colors hover:bg-[var(--c-tint)] hover:text-[var(--c-ink)]"
              >
                <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden />
              </button>
            </div>
            <TooltipProvider delayDuration={150}>
              <nav className="flex flex-1 flex-col items-center gap-1 overflow-y-auto px-2 py-2 scroll-coffee">
                {flatItems.map(({ item, groupId }, i) => (
                  <React.Fragment key={`${groupId}:${item.id}`}>
                    {i > 0 && flatItems[i - 1].groupId !== groupId && (
                      <span className="my-1 h-px w-8 shrink-0 bg-[var(--c-line)]" aria-hidden />
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={item.label}
                          onClick={() => railSelect(item)}
                          disabled={item.locked}
                          aria-current={item.active ? "page" : undefined}
                          className={cn(
                            "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors",
                            item.locked
                              ? "cursor-not-allowed text-[var(--c-ink-ghost)]"
                              : item.active
                                ? "bg-[var(--c-brown)] text-[var(--primary-foreground)] shadow-sm"
                                : "text-[var(--c-ink-muted)] hover:bg-[var(--c-tint)] hover:text-[var(--c-ink)]",
                          )}
                        >
                          <item.icon className="h-[18px] w-[18px]" aria-hidden />
                          {item.badge != null && item.badge > 0 && (
                            <span
                              className={cn(
                                "absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-[3px] text-[9px] font-bold tabular-nums",
                                item.badgeTone === "danger" ? "bg-[var(--c-terra)] text-white" : "bg-[var(--c-amber)] text-white",
                              )}
                            >
                              {item.badge > 99 ? "99" : item.badge}
                            </span>
                          )}
                          {item.children?.length && !item.locked ? (
                            <span className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-current opacity-50" aria-hidden />
                          ) : null}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side={dir === "rtl" ? "left" : "right"}>
                        <p className="font-medium">{item.label}</p>
                        {item.children?.length ? (
                          <p className="text-[11px] text-muted-foreground">{item.children.length} sous-sections</p>
                        ) : null}
                        {item.locked ? <p className="text-[11px] text-muted-foreground">{t("sb.lockedHint")}</p> : null}
                      </TooltipContent>
                    </Tooltip>
                  </React.Fragment>
                ))}
              </nav>
            </TooltipProvider>
          </>
        ) : (
          <>
            {/* En-tête de la colonne : espace produit courant */}
            <div className="flex items-center gap-2.5 border-b border-[var(--c-line-faint)] px-4 pb-3 pt-3.5">
              <BlackBarilBrand/>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label={t("sb.collapse")}
                title={`${t("sb.collapse")} (Ctrl+B)`}
                className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--c-ink-muted)] transition-colors hover:bg-[var(--c-tint)] hover:text-[var(--c-ink)]"
              >
                <PanelLeftClose className="h-[17px] w-[17px]" aria-hidden />
              </button>
            </div>

            <TooltipProvider delayDuration={200}>
              <nav className="flex-1 overflow-y-auto px-2 pb-4 scroll-coffee" aria-label={t("sb.title")}>
                <SidebarGroups menu={menu} openMap={openMap} onToggleOpen={toggleOpen} dir={dir} />
              </nav>
            </TooltipProvider>

          </>
        )}
      </aside>

      {/* ---------- Mobile : panneau coulissant (Sheet) ---------- */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent
          side={dir === "rtl" ? "right" : "left"}
          className="w-[280px] gap-0 border-[var(--c-line)] bg-[var(--c-paper)] p-0"
        >
          <SheetHeader className="border-b border-[var(--c-line-faint)] px-4 py-3 text-start">
            <SheetTitle className="flex items-center gap-2.5 text-[13px] font-bold text-[var(--c-ink-deep)]">
              <BlackBarilBrand/>

            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-2 py-2 scroll-coffee">
            <TooltipProvider delayDuration={200}>
              <SidebarGroups
                menu={menu}
                openMap={openMap}
                onToggleOpen={toggleOpen}
                dir={dir}
              />
            </TooltipProvider>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
