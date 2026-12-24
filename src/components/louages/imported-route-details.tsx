'use client'
import pilot from '@/data/louages/kairouan-sousse.json'
import { LOUAGE_STATIONS } from '@/lib/louage-reference'
import { LineTerritories } from './line-territories'
import styles from './louages.module.css'

export function ImportedRouteDetails({ districts }: { districts: Record<string, string> }) {
  const origin = LOUAGE_STATIONS.find(station => station.id === pilot.originStationId)!
  const destination = LOUAGE_STATIONS.find(station => station.id === pilot.destinationStationId)!
  return <div className={styles.importDetails}>
    <dl><dt>Source</dt><dd>{pilot.sourceFile} · livraison du {pilot.receivedOn.split('-').reverse().join('/')}</dd>
      <dt>Nature du parcours</dt><dd>{pilot.realPathDeclaredOn ? `Chemin réel déclaré par l’utilisateur le ${pilot.realPathDeclaredOn.split('-').reverse().join('/')}` : 'Parcours de test fourni'}</dd>
      <dt>Contenu</dt><dd>{pilot.inspection.features} tronçons · {pilot.inspection.parts} parties linéaires</dd>
      <dt>Longueur géométrique cumulée</dt><dd>≈ {pilot.inspection.geometryKm.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km de tronçons</dd>
      <dt>Connectivité exacte</dt><dd>{pilot.inspection.components} ensembles disjoints · {pilot.inspection.branchVertices} sommets de branchement</dd>
      <dt>Assemblage géométrique</dt><dd>Raccordements des tronçons à finaliser ; aucun lien ajouté automatiquement</dd>
      <dt>Sens de circulation</dt><dd>Attribution aller / retour à documenter séparément</dd>
      <dt>Flotte, fréquences, consommation</dt><dd>Non renseignées · exclues des calculs</dd></dl>
    <p>Le chemin déclaré est conservé tel que fourni. La longueur cumulée additionne toutes les géométries, y compris les carrefours et branches ; elle ne vaut pas une distance de trajet recalculée. Les discontinuités décrivent la géométrie du fichier.</p>
    <LineTerritories line={{ origin, destination }} districts={districts} pendingReason="Ordre des passages à établir après raccordement géométrique et attribution des sens de circulation." />
  </div>
}
