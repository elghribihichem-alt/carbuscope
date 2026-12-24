'use client'

// CarbuScope — « Le Waze du carburant » (cahier des charges v2.0)
// Page orchestratrice — T50 : 3 espaces produit partageant une même base :
//   · Portail enseigne (fusion Observatoire + Portail + Back-office + Shadow
//     + Agents terrain — blueprint 8 groupes, naviguée par nav.espace)
//   · Mobile B2C (aperçu)
//   · Super Administration (réservée au compte racine)
// V7 : accès conditionné à une session réelle (cookie signé, /api/auth/session).

import { useSyncExternalStore, useEffect, useState } from "react"
import dynamic from "next/dynamic"
import {usePathname,useRouter} from "next/navigation"
import {WelcomePage} from "@/components/public/welcome-page"
import { useAppStore, type Role } from '@/store/app-store'
import { useI18n } from '@/lib/i18n'
import { useDeepLinks } from '@/hooks/use-deep-links'
import { WorkspacePanel } from '@/components/shell/workspace-controls'
import {WorkspaceTopbar} from '@/components/shell/workspace-topbar'
import {TenantActivityTracker} from '@/components/shell/tenant-activity-tracker'
import {TenantAccessSync} from '@/components/shell/tenant-access-sync'
import { AppSidebar } from '@/components/shell/app-sidebar'
import { AppFooter } from '@/components/shell/app-footer'
import { LoginGate } from '@/components/auth/login-gate'
import { AuthSplash } from '@/components/auth/login-screen'
import type { SessionUser } from '@/lib/types'

// Charge les espaces métier lorsqu'ils sont ouverts après la connexion.
const BrandSpaceView = dynamic(
  () => import('@/components/fused/brand-space-view').then(m => m.BrandSpaceView),
  { ssr: false, loading: () => <AuthSplash /> }
)
const MobileB2CView = dynamic(
  () => import('@/components/mobile/mobile-b2c-view').then(m => m.MobileB2CView),
  { ssr: false, loading: () => <AuthSplash /> }
)
const SuperAdminView = dynamic(
  () => import('@/components/superadmin/superadmin-view').then(m => m.SuperAdminView),
  { ssr: false, loading: () => <AuthSplash /> }
)

// Détection d'hydratation sûre : faux pendant le rendu serveur / première passe
// client, vrai ensuite — sans setState dans un effet (règle react-hooks).
const emptySubscribe = () => () => {}
function useHydrated() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
}

function WorkspaceDeepLinks(){useDeepLinks();return null}

export default function Home() {
  const pathname=usePathname(),router=useRouter()
  const [requestedHash]=useState(()=>{if(typeof window==='undefined')return '';const params=new URLSearchParams(window.location.hash.slice(1));return ['mode','espace','tab','portail','station'].some(key=>params.has(key))?window.location.hash:''})
  const mode = useAppStore(s => s.mode)
  const session = useAppStore(s => s.session)
  const authStatus = useAppStore(s => s.authStatus)
  const setSession = useAppStore(s => s.setSession)
  const setAuthStatus = useAppStore(s => s.setAuthStatus)
  const setRole = useAppStore(s => s.setRole)
  const setBrandSlug = useAppStore(s => s.setBrandSlug)
  const setMode = useAppStore(s => s.setMode)
  const espace = useAppStore(s => s.nav.espace ?? "observatoire")
  const tab = useAppStore(s => s.tab)
  const { dir } = useI18n()

  // T41 phase 7 — deep-links : restaure #mode=…&tab=… au chargement et reflète
  // l'état de navigation dans l'URL (replaceState, discret). T50 : les modes
  // historiques du hash sont convertis vers l'espace fusionné.
  // Deep links mount with the login/workspace only; public anchors remain native.

  // V7 — bootstrap de session : le cookie httpOnly signé fait foi. Une session
  // serveur valide rouvre l'application ; sinon l'écran de connexion réapparaît.
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    let alive = true
    fetch("/api/auth/session")
      .then(r => r.json())
      .then((d: { user?: SessionUser | null }) => {
        if (!alive) return
        if (d.user) {
          setSession(d.user)
          setAuthStatus("auth")
          // Rôle « métier » pour les onglets de l'observatoire : la racine Super
          // Admin navigue comme un administrateur complet (convention démo).
          setRole(d.user.role === "SUPER_ADMIN" ? "ADMIN" : (d.user.role as Role))
          if (d.user.brandSlug) setBrandSlug(d.user.brandSlug)
          // Espace d'accueil du compte ; un lien (#mode=…) autorisé pour lui prend ensuite le relais.
          setMode(d.user.role === "SUPER_ADMIN" ? "superadmin" : "portail")
        }
        setBooted(true)
      })
      .catch(() => { if (alive) setBooted(true) })
    return () => { alive = false }
  }, [])

  // Chacun son espace : un mode que le compte n'a pas est ramené à son espace d'accueil (garde défensive).
  const isSuperAdmin = session?.role === "SUPER_ADMIN"
  const effectiveMode = session && !session.spaces.includes(mode) ? (isSuperAdmin ? 'superadmin' : 'portail') : mode
  useEffect(()=>{document.documentElement.style.setProperty('--cs-header-h','0px')},[])
  // Charte BLACK BARIL : espace enseigne et console d'administration. L'application grand public garde son aperçu.
  const charte = effectiveMode !== 'mobile'
  useEffect(()=>{if(pathname==='/connexion'&&booted&&authStatus==='auth'&&session)router.replace('/'+window.location.hash)},[pathname,booted,authStatus,session,router])

  // Attend l'hydratation : évite tout écart pendant la restauration de la
  // session persistée (localStorage), puis révèle écran de connexion ou app.
  const mounted = useHydrated()

  if (!mounted || !booted) return <AuthSplash />
  if (authStatus !== "auth" || !session) return pathname==='/connexion'?<><WorkspaceDeepLinks/><LoginGate/></>:<WelcomePage loginHref={'/connexion'+requestedHash}/>

  return (
    <><WorkspaceDeepLinks/><div dir={dir} className={`flex min-h-screen flex-col bg-[var(--c-page)] text-foreground${charte ? ' bb-lagune' : ''}`}>
      {/* En-tête figé (sticky top-0) : identité, 3 espaces produit, alertes, compte */}
      <WorkspacePanel/>
      <TenantAccessSync/><TenantActivityTracker/>
      {/* T46 — navigation verticale en accordéon (desktop) + Sheet (mobile).
          La sidebar se colle sous l'en-tête figé et défile indépendamment. */}
      <div className="flex flex-1 items-stretch">
        <AppSidebar mode={effectiveMode} />
        <main className="flex min-w-0 flex-1 flex-col" id="contenu">
        <WorkspaceTopbar/>
        {effectiveMode === 'portail' && <BrandSpaceView key={session.id+':'+(session.tenantId??'platform')+':'+(session.matrix?.revision??'')} />}
        {effectiveMode === 'mobile' && <MobileB2CView />}
        {effectiveMode === 'superadmin' && <SuperAdminView />}
        </main>
      </div>
      <AppFooter identity={charte ? 'black-baril' : 'carbuscope'} />
    </div></>
  )
}
