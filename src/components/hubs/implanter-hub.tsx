'use client'
import { useState } from 'react'
import { HubSimulationWorkspace } from './simulation-workspace'
import { EvaluerPoint } from './evaluer-point'
import { BandeauDemonstration } from '@/components/demonstration/bandeau-demonstration'
import styles from './point.module.css'
import type { SiteInput } from '@/lib/hubs-workspace'

/** Onglet « Implanter un hub » : chercher des emplacements (moteur de grille existant) ou évaluer un point précis. */
let modeMemorise: 'chercher' | 'evaluer' = 'evaluer'
export function ImplanterHub({ onCreerDossier }: { onCreerDossier?: (values: SiteInput) => Promise<void> }) {
  const [mode, setModeEtat] = useState<'chercher' | 'evaluer'>(modeMemorise)
  const setMode = (m: 'chercher' | 'evaluer') => { modeMemorise = m; setModeEtat(m) }
  return <div className="min-w-0">
    <div className="flex flex-wrap items-center gap-3 px-3 pt-3 md:px-5">
      <div className={styles.modes} role="group" aria-label="Mode de simulation">
        <button type="button" aria-pressed={mode === 'evaluer'} onClick={() => setMode('evaluer')}>Évaluer un point</button>
        <button type="button" aria-pressed={mode === 'chercher'} onClick={() => setMode('chercher')}>Chercher des emplacements</button>
      </div>
    </div>
    {mode === 'chercher' ? <HubSimulationWorkspace /> : <section className="min-w-0 space-y-3 px-3 pb-5 pt-3 md:px-5" aria-labelledby="hub-point-titre">
      <BandeauDemonstration jeux={['parc']} />
      <div><h2 id="hub-point-titre" className="text-lg font-semibold">Évaluer un emplacement de hub</h2>
        <p className="text-sm text-muted-foreground">Tout se mesure depuis le point : population, accès, stations de l’enseigne (synergie), autres hubs, concurrence des services. Le score ne repose que sur des données réelles ; les autres sont affichées sans être notées.</p></div>
      <EvaluerPoint objectif="hub" onCreerDossier={onCreerDossier} />
    </section>}
  </div>
}
