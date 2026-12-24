'use client'
import {ModuleHeader} from '@/components/shell/module-page'

// T50 — Espace enseigne fusionné : UN seul espace « Portail enseigne » qui
// embarque les modules historiques, sélectionnés par nav.espace :
//   observatoire (11 onglets) · portail (tableau de bord enseigne) ·
//   shadow (Shadow Market) · backoffice (plateforme) · agents (aperçu
//   application agents terrain).
// La sidebar (blueprint 8 groupes) pilote nav.espace ; l'en-tête ne propose
// plus que 3 espaces produit.

import { useAppStore } from "@/store/app-store"
import { NAV_DEFAULTS } from "@/components/shell/app-sidebar"
import dynamic from 'next/dynamic'
import {allows,navigationModule} from '@/lib/tenant/matrix-policy'
import type { Espace } from "@/store/app-store"

// Each destination is loaded when opened; visiting stations must not load
// campaigns, feasibility calculators, Shadow Market and every other workspace.
function ModuleLoading() {
  return <div className="p-6 text-sm text-muted-foreground" role="status">Chargement du module…</div>
}
const DashboardWorkspace = dynamic(() => import('@/components/dashboard/dashboard-workspace').then(m => m.DashboardWorkspace), { loading: ModuleLoading })
const DataWorkspace = dynamic(() => import('@/components/settings/data-workspace').then(m => m.DataWorkspace), { loading: ModuleLoading })
const TenantMatrix = dynamic(() => import('@/components/settings/tenant-matrix').then(m => m.TenantMatrix), { loading: ModuleLoading })
const TenantHistory = dynamic(() => import('@/components/settings/tenant-history').then(m => m.TenantHistory), { loading: ModuleLoading })
const NomsDesLieux = dynamic(() => import('@/components/settings/noms-des-lieux').then(m => m.NomsDesLieux), { loading: ModuleLoading })
const StationsTab = dynamic(() => import('@/components/stations/stations-tab').then(m => m.StationsTab), { loading: ModuleLoading })
const CompetitionTab = dynamic(() => import('@/components/competition/competition-tab').then(m => m.CompetitionTab), { loading: ModuleLoading })
const CalculatorsTab = dynamic(() => import('@/components/calculators/calculators-tab').then(m => m.CalculatorsTab), { loading: ModuleLoading })
const ImplantationTab = dynamic(() => import('@/components/implantation/implantation-tab').then(m => m.ImplantationTab), { loading: ModuleLoading })
const PricesTab = dynamic(() => import('@/components/prices/prices-tab').then(m => m.PricesTab), { loading: ModuleLoading })
const IntelligenceWorkspace = dynamic(() => import('@/components/intelligence/workspace').then(m => m.IntelligenceWorkspace), { loading: ModuleLoading })
const RoadTrafficWorkspace = dynamic(() => import('@/components/traffic/traffic-workspace').then(m => m.RoadTrafficWorkspace), { loading: ModuleLoading })
const ReportsTab = dynamic(() => import('@/components/reports/reports-tab').then(m => m.ReportsTab), { loading: ModuleLoading })
const SettingsTab = dynamic(() => import('@/components/settings/settings-tab').then(m => m.SettingsTab), { loading: ModuleLoading })
const DemographieTerrain = dynamic(() => import('@/components/demographie/demographie-terrain').then(m => m.DemographieTerrain), { loading: ModuleLoading })
const PortalView = dynamic(() => import('@/components/portal/portal-view').then(m => m.PortalView), { loading: ModuleLoading })
const BackofficeView = dynamic(() => import('@/components/backoffice/backoffice-view').then(m => m.BackofficeView), { loading: ModuleLoading })
const ShadowView = dynamic(() => import('@/components/shadow/shadow-view').then(m => m.ShadowView), { loading: ModuleLoading })
const MobileAgentView = dynamic(() => import('@/components/mobile/mobile-agent-view').then(m => m.MobileAgentView), { loading: ModuleLoading })
const LouagesWorkspace = dynamic(() => import('@/components/louages/louages-workspace').then(m => m.LouagesWorkspace), { loading: ModuleLoading })

const VALID_ESPACES: Espace[] = ["observatoire", "portail", "shadow", "backoffice", "agents"]

export function BrandSpaceView() {
  const session=useAppStore(s=>s.session)
  const setTab = useAppStore(s=>s.setTab)
  const portalTab = useAppStore(s=>s.nav.portail)
  const tab = useAppStore(s => s.tab)
  const brandSlug = useAppStore(s => s.brandSlug)
  const espaceBrut = useAppStore(s => s.nav.espace)
  const espace: Espace =
    espaceBrut && VALID_ESPACES.includes(espaceBrut as Espace)
      ? (espaceBrut as Espace)
      : (NAV_DEFAULTS.espace as Espace)

  const unified=(espace==='observatoire'&&tab==='veille')||(espace==='portail'&&['reviews','intelligence'].includes(portalTab??''))
  if(unified){if(!allows(session?.matrix,'reviews')&&!allows(session?.matrix,'watch'))return <div className="bb-module-page"><ModuleHeader title="Accès restreint" category="Matrice" description="La Matrice de votre enseigne ne vous donne pas accès à ce module."/></div>;const initialTab=espace==='portail'&&portalTab==='reviews'?'reviews':'overview';return <IntelligenceWorkspace key={initialTab} initialTab={initialTab}/>}
  const activeModule=navigationModule(espace,tab,portalTab??'dashboard')
  const canOpenData=espace==='portail'&&portalTab==='api'&&['integrations','prices','stations'].some(key=>allows(session?.matrix,key as 'integrations'|'prices'|'stations'))
  if(session?.role!=='SUPER_ADMIN'&&!canOpenData&&!allows(session?.matrix,activeModule))return <div className="bb-module-page"><ModuleHeader title="Accès restreint" category="Matrice" description="La Matrice de votre enseigne ne vous donne pas accès à ce module. Choisissez une rubrique autorisée ou contactez votre administrateur."/></div>
  if(espace==='portail'&&portalTab==='lieux')return <NomsDesLieux/>
  if(activeModule==='matrix')return portalTab==='history'?<TenantHistory/>:<TenantMatrix/>
  if(espace==='portail'&&portalTab==='api')return <DataWorkspace/>
  if(espace==='portail'&&portalTab==='louages')return <LouagesWorkspace key={session?.tenantId ?? 'platform'}/>

  // Compatibilité des anciennes destinations sans écran dupliqué.
  if (espace==='portail' && portalTab==='stations') return <StationsTab key={brandSlug}/>
  if (espace==='portail' && (!portalTab || portalTab==='dashboard')) return <DashboardWorkspace/>

  // -- Observatoire B2B (11 onglets, verrous TAB_ACCESS gérés par chaque vue) --
  if (espace === "observatoire") {
    return (
      <>
        {tab === "dashboard" && <DashboardWorkspace />}
        {(tab==='stations'||tab==='map') && <StationsTab key={brandSlug}/>}
        {tab === "competition" && <CompetitionTab />}
        {tab === "traffic" && <RoadTrafficWorkspace key={session?.tenantId + ":" + session?.id + ":" + session?.matrix?.revision} />}
        {tab === "calculators" && <CalculatorsTab />}
        {tab === "implantation" && <ImplantationTab />}
        {tab === "prices" && <PricesTab />}
        
        {tab === "reports" && <ReportsTab />}
        {tab === "demographie" && <DemographieTerrain />}
        {tab === "settings" && <SettingsTab />}
      </>
    )
  }

  // -- Portail enseigne (tableau de bord, stations, avis, API) --
  if (espace === "portail") return <PortalView />

  // -- Shadow Market (marché parallèle) --
  if (espace === "shadow") return <ShadowView />

  // -- Back-office plateforme --
  if (espace === "backoffice") return <BackofficeView />

  // -- Aperçu application agents terrain --
  return <MobileAgentView />
}
