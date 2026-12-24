'use client'
import { useNomLieu } from '@/components/territoire/lieux'
import { districtDuLieu, type LouageLine } from '@/lib/louages'
import styles from './louages.module.css'

/** Only endpoints are known; do not intersect a schematic chord with administrative polygons. */
export function LineTerritories({ line, districts, pendingReason = 'Non déterminés · tracé routier ou relevé terrain requis.' }: { line: Pick<LouageLine, 'origin' | 'destination'>; districts: Record<string, string>; pendingReason?: string }) {
  const lieu = useNomLieu()
  return <div className={styles.territories}>
    <h3>Territoires de la ligne</h3>
    <p>Extrémités fournies ou indicatives, selon la ligne. Les territoires traversés seront renseignés sur un itinéraire réel validé, séparément pour chaque sens.</p>
    {(['aller', 'retour'] as const).map(direction => {
      const [origin, destination] = direction === 'aller' ? [line.origin, line.destination] : [line.destination, line.origin]
      return <details key={direction} open={direction === 'aller'}><summary>Sens {direction} · {origin.name} → {destination.name}</summary>
        <div className={styles.territoryScroll}><table><thead><tr><th>Étape</th><th>District du tenant</th><th>Gouvernorat</th><th>Délégation</th></tr></thead><tbody>
          <tr><td>Origine</td><td>{districtDuLieu(districts, origin.governorate) ?? 'À documenter'}</td><td>{lieu.gouv(origin.governorate)}</td><td>À documenter</td></tr>
          <tr><td>Passages</td><td colSpan={3}>{pendingReason}</td></tr>
          <tr><td>Destination</td><td>{districtDuLieu(districts, destination.governorate) ?? 'À documenter'}</td><td>{lieu.gouv(destination.governorate)}</td><td>À documenter</td></tr>
        </tbody></table></div>
      </details>
    })}
  </div>
}
