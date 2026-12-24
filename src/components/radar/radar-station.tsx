'use client'
import { EvaluerPoint } from '@/components/hubs/evaluer-point'

/** Opportunity Radar › Simuler une station : un emplacement (clic, coordonnées) ou un lot de la veille terrain. */
export function RadarStation() {
  return <section className="min-w-0 space-y-3" aria-labelledby="radar-station-titre">
    <div><h2 id="radar-station-titre" className="text-lg font-semibold">Simuler l’implantation d’une station-service</h2>
      <p className="text-sm text-muted-foreground">Tout se mesure depuis le point : population, accès, stations de l’enseigne (cannibalisation), stations concurrentes (pression), hubs de services réels de l’enseigne. Le score ne repose que sur des données réelles ; les autres sont affichées sans être notées.</p></div>
    <EvaluerPoint objectif="station" />
  </section>
}
