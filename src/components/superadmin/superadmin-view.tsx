'use client'
import {ModuleHeader} from '@/components/shell/module-page'

// Super Administration (T33) — espace racine de pilotage SaaS de CarbuScope :
// contrats des enseignes clientes, facturation, comptes utilisateurs, audit.
// Accès réservé au compte super-administrateur (flag isSuperAdmin du compte démo).

import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { BarChart3, Bot, FileSignature, Fuel, Layers, LayoutDashboard, MapPinned, Megaphone, Radar, Receipt, ScrollText, Activity, UsersRound, Wrench, type LucideIcon } from "lucide-react"
import { useI18n, type DictKey } from "@/lib/i18n"
import { useAppStore } from "@/store/app-store"
import { SaOverview } from "./sa-overview"
import { SaSupervision } from "./sa-supervision"
import { SaModules } from "./sa-modules"
import { SaCitizen } from "./sa-citizen"
import { SaTraffic } from "./sa-traffic"
import { SaReportMonitoring } from "./sa-report-monitoring"
import { SaMissions } from "./sa-missions"
import { SaShadowPublications } from "./sa-shadow-publications"
import { SaStations } from "./sa-stations"
import { SaContracts } from "./sa-contracts"
import { SaPlans } from "./sa-plans"
import { SaInvoices } from "./sa-invoices"
import { SaUsers } from "./sa-users"
import { SaDemographie } from "./sa-demographie"
import { SaAiAgent } from "./sa-ai-agent"
import { SaCarto } from "./sa-carto"
import { SaAudit } from "./sa-audit"
import { SaRadar } from "./sa-radar"
import { SaHubs } from "./sa-hubs"
import { SaMedia } from "./sa-media"

/**
 * En-tête de chaque écran de la console : même titre que dans le menu. Les écrans absents de cette table
 * (modules, citoyens, trafic, Shadow Market, missions, rapports programmés) portent leur propre en-tête.
 */
const ENTETES: Record<string, { icon: LucideIcon; titre: DictKey; description: string }> = {
  overview: { icon: LayoutDashboard, titre: "sb.sa.overview", description: "Contrats, facturation, échéances et activité de la plateforme." },
  contracts: { icon: FileSignature, titre: "sb.sa.contracts", description: "Enseignes clientes, offres souscrites, quotas et renouvellements." },
  plans: { icon: Layers, titre: "sb.sa.plans", description: "Offres vendues aux enseignes et leurs limites." },
  invoices: { icon: Receipt, titre: "sb.sa.invoices", description: "Factures, règlements et relances." },
  users: { icon: UsersRound, titre: "sb.sa.users", description: "Comptes de toutes les enseignes et de la plateforme." },
  supervision: { icon: Activity, titre: "sb.sa.supervision", description: "Santé de la plateforme, sauvegardes et qualité des référentiels." },
  audit: { icon: ScrollText, titre: "sb.sa.audit", description: "Toutes les actions sensibles, avec leur auteur et leur date." },
  stations: { icon: Fuel, titre: "sb.sa.stationNetwork", description: "Référentiel commun des stations et corrections proposées par les enseignes." },
  demo: { icon: BarChart3, titre: "sb.sa.demo", description: "Population, urbanisation et parc automobile, par gouvernorat, délégation et cité." },
  radar: { icon: Radar, titre: "sb.sa.radar", description: "Poids du scoring, seuils et indicateurs territoriaux." },
  hubs: { icon: Wrench, titre: "sb.sa.hubs", description: "Suivi des centres de services et des études d’implantation." },
  media: { icon: Megaphone, titre: "sb.sa.media", description: "Panneaux, propriétaires, permissions et audience." },
  ai: { icon: Bot, titre: "sb.sa.ai", description: "Tâches de l’agent et activation par enseigne." },
  carto: { icon: MapPinned, titre: "sb.sa.carto", description: "Zone de couverture des cartes de la plateforme." },
}

export function SuperAdminView() {
  const { t } = useI18n()
  const account = useAppStore(s => s.session)
  // T46 — sous-navigation pilotée par la sidebar (store) : nav.superadmin ?? "overview"
  const setNav = useAppStore(s => s.setNav)
  const tab = useAppStore(s => s.nav.superadmin) ?? "overview"
  const setTab = (v: string) => setNav("superadmin", v)
  const entete = ENTETES[tab]

  return (
    <div className="bb-module-page bb-platform-page space-y-4">
      {entete && <ModuleHeader title={t(entete.titre)} category="Administration de la plateforme" icon={entete.icon} description={entete.description} actions={<><Badge variant="outline">Accès racine</Badge><span className="text-xs text-muted-foreground">{account?.name ?? 'Super-admin'}</span></>}/>}

      {/* Sections (9 — Démographie ajoutée en T35 après Utilisateurs, demande
          utilisateur Phase 4) — T46 : la sous-navigation est portée par la
          sidebar verticale, plus de barre d'onglets horizontale ici. */}
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsContent value="overview" className="mt-0 space-y-4">
          <SaOverview onNavigate={setTab} />
        </TabsContent>
        <TabsContent value="modules" className="mt-0 space-y-4">
          <SaModules />
        </TabsContent>
        <TabsContent value="stations" className="mt-0 space-y-4">
          <SaStations />
        </TabsContent>
        <TabsContent value="report-programming" className="mt-0 space-y-4">
          <SaReportMonitoring />
        </TabsContent>
        <TabsContent value="missions" className="mt-0 space-y-4">
          <SaMissions />
        </TabsContent>
        <TabsContent value="shadow" className="mt-0 space-y-4">
          <SaShadowPublications />
        </TabsContent>
        <TabsContent value="traffic" className="mt-0 space-y-4">
          <SaTraffic />
        </TabsContent>
        <TabsContent value="citizen" className="mt-0 space-y-4">
          <SaCitizen />
        </TabsContent>
        <TabsContent value="supervision" className="mt-0 space-y-4">
          <SaSupervision />
        </TabsContent>
        <TabsContent value="contracts" className="mt-0 space-y-4">
          <SaContracts />
        </TabsContent>
        <TabsContent value="plans" className="mt-0 space-y-4">
          <SaPlans />
        </TabsContent>
        <TabsContent value="invoices" className="mt-0 space-y-4">
          <SaInvoices />
        </TabsContent>
        <TabsContent value="users" className="mt-0 space-y-4">
          <SaUsers />
        </TabsContent>
        <TabsContent value="demo" className="mt-0 space-y-4">
          <SaDemographie />
        </TabsContent>
        {/* T54-B2 — volet « Opportunity Radar » : poids du moteur de scoring,
            seuils et éditeurs d'indicateurs (pouvoir d'achat / foncier). */}
        <TabsContent value="radar" className="mt-0 space-y-4">
          <SaRadar />
        </TabsContent>
        {/* T54-Cb — volet « Mobility Hub » : supervision réseau des TMP
            (lecture seule SA en V1 — KPIs, entonnoir, table des hubs). */}
        <TabsContent value="hubs" className="mt-0 space-y-4">
          <SaHubs />
        </TabsContent>
        {/* T60 — volet « Média (référentiel) » : panneaux & faces, propriétaires,
            matrice de permissions + aperçu, trafic & audience, audit, moteur. */}
        <TabsContent value="media" className="mt-0 space-y-4">
          <SaMedia />
        </TabsContent>
        <TabsContent value="ai" className="mt-0 space-y-4">
          <SaAiAgent />
        </TabsContent>
        <TabsContent value="carto" className="mt-0 space-y-4">
          <SaCarto />
        </TabsContent>
        <TabsContent value="audit" className="mt-0 space-y-4">
          <SaAudit />
        </TabsContent>
      </Tabs>
    </div>
  )
}
