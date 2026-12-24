'use client'

import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ModuleHeader } from '@/components/shell/module-page'
import { allows } from '@/lib/tenant/matrix-policy'
import { useAppStore } from '@/store/app-store'
import { TenantProfileCard } from './tenant-profile-card'
import { SettingsLanguageCard } from './settings-language-card'

export function SettingsTab() {
  const session = useAppStore(state => state.session)
  const setNav = useAppStore(state => state.setNav)
  const canOpenMatrix = session?.role === 'SUPER_ADMIN' || allows(session?.matrix, 'matrix')

  return <div className="bb-module-page space-y-4">
    <ModuleHeader title="Paramètres" category="Administration" description="Identité de votre espace et langue de l’interface."/>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <TenantProfileCard key={session?.id + ':' + session?.tenantId + ':' + session?.matrix?.revision}
        brandName={session?.brandName || 'Non renseignée'} brandSlug={session?.brandSlug || 'Non renseignée'}/>
      <SettingsLanguageCard/>
      {canOpenMatrix && <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4" aria-hidden/>Utilisateurs et accès</CardTitle>
          <CardDescription>Consultez les comptes, les profils et les autorisations de votre enseigne.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => { setNav('espace', 'portail'); setNav('portail', 'matrix') }}>Ouvrir la Matrice</Button>
        </CardContent>
      </Card>}
    </div>
  </div>
}
