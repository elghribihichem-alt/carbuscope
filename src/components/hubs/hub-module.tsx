'use client'

import { useCallback, useState } from 'react'
import { FileStack, MapPinPlus, Warehouse, Wrench } from 'lucide-react'
import { DemandesWorkspace, type Depart } from '@/components/dossiers/demandes-workspace'
import { PointsWorkspace } from '@/components/registre/points-workspace'
import { useEspacePoints } from '@/components/registre/use-espace'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { ModuleTabs, type ModuleTab } from '@/components/shell/module-tabs'
import { Button } from '@/components/ui/button'
import { allows } from '@/lib/tenant/matrix-policy'
import { useAppStore } from '@/store/app-store'
import { EvaluerPoint } from './evaluer-point'

/** Le parcours d'un hub : qui répare déjà les voitures, ce que vaut un emplacement, puis le dossier et sa décision. */
const ONGLETS: ModuleTab[] = [
  { id: 'garages', label: 'Garages et ateliers', icon: Warehouse },
  { id: 'emplacement', label: 'Étudier un emplacement', icon: MapPinPlus },
  { id: 'dossiers', label: 'Dossiers de hub', icon: FileStack },
]

export function HubModule() {
  const demande = useAppStore(s => s.nav.hubs), setNav = useAppStore(s => s.setNav), matrix = useAppStore(s => s.session?.matrix)
  const [depart, setDepart] = useState<Depart | null>(null), oublier = useCallback(() => setDepart(null), [])
  // Un ancien onglet enregistré dans le navigateur (carte, études…) ramène au premier.
  const onglet = ONGLETS.some(o => o.id === demande) ? demande! : 'garages', aller = (id: string) => setNav('hubs', id)
  return <div className="bb-module-page">
    <ModuleHeader title="Mobility Hubs" icon={Wrench} description="Où ouvrir un centre de services auto : les garages déjà là, ce que vaut un emplacement, et la décision." />
    <ModuleTabs value={onglet} onChange={aller} items={ONGLETS} label="Mobility Hubs">
      <div className="pt-4">
        {onglet === 'garages' && <Garages />}
        {onglet === 'emplacement' && <EvaluerPoint objectif="hub" onCreer={allows(matrix, 'hubs', 'create') ? (p, nom) => { setDepart({ point: [p.lng, p.lat], lieu: nom }); aller('dossiers') } : undefined} />}
        {onglet === 'dossiers' && <DemandesWorkspace objet="hub" depart={depart} onDepartLu={oublier} />}
      </div>
    </ModuleTabs>
  </div>
}

const URL_GARAGES = '/api/hubs/garages'
function Garages() {
  const { espace, erreur, recharger, reessayer } = useEspacePoints(URL_GARAGES)
  if (erreur) return <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={reessayer}>Réessayer</Button></p>
  return espace ? <PointsWorkspace espace={espace} url={URL_GARAGES} recharger={recharger} /> : <p role="status" className={styles.vide}>Chargement…</p>
}
