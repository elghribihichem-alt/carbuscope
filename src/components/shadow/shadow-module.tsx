'use client'

import { useState } from 'react'
import { Ghost, MapPinned, TrendingDown } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { ModuleTabs, type ModuleTab } from '@/components/shell/module-tabs'
import { Button } from '@/components/ui/button'
import { useEspacePoints } from '@/components/registre/use-espace'
import type { Etat } from '@/lib/registre-terrain'
import { useAppStore } from '@/store/app-store'
import { ImpactWorkspace } from './impact-workspace'
import { PointsWorkspace } from '@/components/registre/points-workspace'

const URL_POINTS = '/api/shadow/points'
const ONGLETS: ModuleTab[] = [{ id: 'points', label: 'Points', icon: MapPinned }, { id: 'impact', label: 'Impact sur mon réseau', icon: TrendingDown }]

export function ShadowModule() {
  const demande = useAppStore(s => s.nav.shadow), setNav = useAppStore(s => s.setNav), onglet = ONGLETS.some(o => o.id === demande) ? demande! : 'points'
  const { espace, erreur, recharger, reessayer } = useEspacePoints(URL_POINTS), [depart, setDepart] = useState<Etat | ''>('')
  return <div className="bb-module-page">
    <ModuleHeader title="Shadow Market" icon={Ghost} description="Où se vend le carburant hors des stations, et lesquelles des vôtres sont les plus exposées." />
    <ModuleTabs value={onglet} onChange={id => { setDepart(''); setNav('shadow', id) }} items={ONGLETS} label="Shadow Market">
      <div className="pt-4">
        {erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={reessayer}>Réessayer</Button></p>
          : !espace ? <p role="status" className={styles.vide}>Chargement…</p>
          : onglet === 'points' ? <PointsWorkspace key={depart} espace={espace} url={URL_POINTS} depart={depart} recharger={recharger} />
          : <ImpactWorkspace espace={espace} verifier={() => { setDepart('REPERE'); setNav('shadow', 'points') }} />}
      </div>
    </ModuleTabs>
  </div>
}
