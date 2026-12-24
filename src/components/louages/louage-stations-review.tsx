'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { LOUAGE_STATION_CATALOG, LOUAGE_MAP_STATIONS } from '@/lib/louage-reference'
import { LOUAGE_WAVE, LOUAGE_WAVE_REVIEW, LOUAGE_WAVE_REFERENCE } from '@/lib/louage-delivery'
import styles from './louages.module.css'

export function LouageStationsReview() {
  const [onlyReview, setOnlyReview] = useState(true)
  const pending = LOUAGE_WAVE_REVIEW.filter(row => !row.mapEligible)
  const rows = onlyReview ? LOUAGE_STATION_CATALOG.filter(row => row.coordinateStatus === 'ADMIN_REVIEW') : LOUAGE_STATION_CATALOG
  return <section className={styles.importSection} aria-label="Contrôle du référentiel des gares" id="louage-stations-review">
    <header><div><h2>Gares recensées · contrôle de la livraison</h2><p>{LOUAGE_STATION_CATALOG.length} fiches conservées · {LOUAGE_MAP_STATIONS.length} affichables · {pending.length} à vérifier hors carte.</p></div><Button size="sm" variant="outline" onClick={() => setOnlyReview(value => !value)}>{onlyReview ? 'Voir toutes les gares' : 'Voir les gares à vérifier'}</Button></header>
    <p className="mb-4 text-xs leading-relaxed text-muted-foreground">Révision reçue le {LOUAGE_WAVE.receivedOn.split('-').reverse().join('/')} · source OSM déclarée du {LOUAGE_WAVE.declaredSourceDate.split('-').reverse().join('/')}. Contrôle spatial sur {LOUAGE_WAVE_REFERENCE.source}, livraison du {LOUAGE_WAVE_REFERENCE.receivedOn.split('-').reverse().join('/')}. La version précédente est conservée pour la traçabilité. Un rattachement cohérent avec ces contours ne prouve pas la présence d’une gare sur le terrain.</p>
    <div className={styles.tableScroll}><table aria-label="Qualité des gares de louages"><thead><tr><th>Gare et identifiant</th><th>Caractère</th><th>Coordonnées livrées</th><th>Rattachement livré</th><th>Lecture des contours</th><th>État</th></tr></thead><tbody>{rows.map(station => {
      const checked = LOUAGE_WAVE_REVIEW.find(row => row.station.id === station.id)
      return <tr key={station.id}><td><strong>{station.name}</strong><small>{station.id} · {station.source}</small></td><td>{station.setting === 'RURAL' ? 'Rural' : 'Urbain'}</td><td>{station.lat}<small>{station.lng}</small></td><td>{station.governorate}<small>{station.delegation ?? 'Non renseignée'}</small></td><td>{checked?.governorate ?? 'Livraison antérieure'}<small>{checked?.delegation ?? 'Contrôle non réalisé dans cette vague'}</small></td><td>{station.coordinateStatus === 'ADMIN_REVIEW' ? <><strong>À vérifier · hors carte</strong><small>{station.issues?.join(' ')}</small></> : checked ? 'Rattachement cohérent · position fournie' : 'Position fournie'}</td></tr>
    })}</tbody></table></div>
  </section>
}
