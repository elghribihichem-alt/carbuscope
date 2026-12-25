'use client'

import { useCallback, useState } from 'react'
import { FileStack, MapPinOff, MapPinPlus, Radar } from 'lucide-react'
import { EvaluerPoint } from '@/components/hubs/evaluer-point'
import { ModuleHeader } from '@/components/shell/module-page'
import { ModuleTabs, type ModuleTab } from '@/components/shell/module-tabs'
import { allows } from '@/lib/tenant/matrix-policy'
import { useAppStore } from '@/store/app-store'
import { DemandesWorkspace, type Depart } from '@/components/dossiers/demandes-workspace'
import { ZonesWorkspace } from './zones-workspace'

/** Le parcours d'une nouvelle station : où il n'y en a pas, ce que vaut un terrain, puis la demande et sa décision. */
const ONGLETS: ModuleTab[] = [
  { id: 'zones', label: 'Zones sans station', icon: MapPinOff },
  { id: 'terrain', label: 'Étudier un terrain', icon: MapPinPlus },
  { id: 'demandes', label: 'Demandes de terrain', icon: FileStack },
]

export function RadarModule() {
  const demande = useAppStore(s => s.nav.radar), setNav = useAppStore(s => s.setNav), matrix = useAppStore(s => s.session?.matrix)
  const [depart, setDepart] = useState<Depart | null>(null), oublier = useCallback(() => setDepart(null), [])
  // Un ancien onglet enregistré dans le navigateur (scoring, franchise…) ramène au premier.
  const onglet = ONGLETS.some(o => o.id === demande) ? demande! : 'zones', aller = (id: string) => setNav('radar', id)
  return <div className="bb-module-page">
    <ModuleHeader title="Opportunity Radar" icon={Radar} description="Où ouvrir une station, ce que vaut un terrain, et la décision." />
    <ModuleTabs value={onglet} onChange={aller} items={ONGLETS} label="Opportunity Radar">
      <div className="pt-4">
        {onglet === 'zones' && <ZonesWorkspace />}
        {onglet === 'terrain' && <EvaluerPoint objectif="station" onCreer={allows(matrix, 'radar', 'create') ? (p, nom) => { setDepart({ point: [p.lng, p.lat], lieu: nom }); aller('demandes') } : undefined} />}
        {onglet === 'demandes' && <DemandesWorkspace objet="station" depart={depart} onDepartLu={oublier} />}
      </div>
    </ModuleTabs>
  </div>
}
