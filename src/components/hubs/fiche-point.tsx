import { COTES } from '@/lib/cote-route'
import type { Evaluation, FichePoint, QualiteDonnee } from '@/lib/fiche-point-types'
import { distance } from '@/lib/stations-carte'
import styles from './point.module.css'

export const n = (v: number) => v.toLocaleString('fr-FR')
const QUALITE: Record<QualiteDonnee, string> = { REEL: 'réel', ESTIME: 'estimé', DEMONSTRATION: 'démonstration', INDISPONIBLE: 'indisponible' }
export const VERDICT: Record<Evaluation['verdict'], string> = { FAVORABLE: 'Favorable', A_ETUDIER: 'À étudier', DEFAVORABLE: 'Défavorable', INSUFFISANT: 'Données insuffisantes' }
const MILIEU: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison (hors agglomération)' }
export const MILIEU_COURT: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison' }
/** Même côté, en face, ou côté non établi (trop près du tracé). */
export const direCote = (memeCote: boolean | null) => memeCote === null ? 'côté non établi' : memeCote ? 'même côté' : 'en face'

/** Les mesures d'un point, sans jugement. Partagé avec les demandes de terrain. */
export function Mesures({ fiche }: { fiche: FichePoint }) {
  const { route } = fiche
  return <>
    <dl className={styles.bloc}><dt>Stations autour du point</dt>{fiche.stations.map(s => <dd key={s.km}><span>à {s.km} km</span><b>{s.enseigne} à vous · {s.concurrentes} concurrente{s.concurrentes > 1 ? 's' : ''}</b></dd>)}
      {fiche.plusProcheEnseigne && <dd className={styles.note}>La vôtre la plus proche : {fiche.plusProcheEnseigne.nom}, à {distance(fiche.plusProcheEnseigne.distanceKm)}.</dd>}
      {fiche.plusProcheConcurrente && <dd className={styles.note}>Concurrente la plus proche : {fiche.plusProcheConcurrente.enseigne} {fiche.plusProcheConcurrente.nom}, à {distance(fiche.plusProcheConcurrente.distanceKm)}.</dd>}</dl>
    <dl className={styles.bloc}><dt>Accès</dt>{fiche.axes.length ? fiche.axes.map(a => <dd key={a.code}><span>{a.code}</span><b>{a.relation === 'SUR_AXE' ? 'sur l’axe' : 'à proximité'} · {n(a.distanceM)} m</b></dd>) : <dd><span>Voirie urbaine</span><b>aucun axe numéroté à 600 m</b></dd>}
      {fiche.corridor && <dd className={styles.note}>Le long de {fiche.corridor.axe}, à 10 km : {fiche.corridor.enseigne} station(s) de l’enseigne, {fiche.corridor.concurrentes} concurrente(s).</dd>}</dl>
    {route && <dl className={styles.bloc}><dt>Sur la même route · {route.axe}{route.cote ? `, ${COTES[route.cote]}` : ''}</dt>
      {route.stations.slice(0, 8).map(s => <dd key={`${s.nom}${s.distanceKm}`}><span><i className={styles.point} style={{ background: s.couleur }} />{s.nom}<small> {s.enseigne}</small></span><b>{distance(s.distanceKm)} · {direCote(s.memeCote)}</b></dd>)}
      <dd className={styles.note}>{route.stations.length ? `${route.stations.length} station${route.stations.length > 1 ? 's' : ''} à 10 km au plus, à vol d’oiseau.${route.stations.length > 8 ? ' Les 8 plus proches sont listées.' : ''}` : 'Aucune station relevée à 10 km.'} Le côté vient de la position : à vérifier sur place.</dd></dl>}
    <dl className={styles.bloc}><dt>Population estimée</dt>{fiche.population.map(p => <dd key={p.km}><span>à {p.km} km</span><b>{n(p.habitants)}</b></dd>)}
      <dd className={styles.note}>Population 2024 des délégations, répartie à la surface{fiche.territoire.densite ? ` · délégation : ${n(fiche.territoire.densite)} hab/km²` : ''}.</dd></dl>
    <dl className={styles.bloc}><dt>Hubs de l’enseigne</dt><dd><span>Le plus proche</span><b>{fiche.hubs.plusProche ? `${fiche.hubs.plusProche.nom} · ${fiche.hubs.plusProche.distanceKm.toLocaleString('fr-FR')} km` : 'aucun hub enregistré'}</b></dd></dl>
  </>
}

export function Fiche({ fiche, titre }: { fiche: FichePoint; titre?: string }) {
  const e = fiche.evaluation
  return <>
    <header className={styles.ficheTete}>
      <div><h3>{titre ?? fiche.territoire.delegation ?? 'Hors délégation'}</h3><small>{titre ? `${fiche.territoire.delegation ?? 'Hors délégation'} · ` : ''}{fiche.territoire.gouvernorat ?? '—'} · {MILIEU[fiche.territoire.milieu]}</small></div>
      {e && <div className={styles.score} data-verdict={e.verdict}><strong>{e.score ?? '—'}</strong><span>{VERDICT[e.verdict]}</span></div>}
    </header>
    <Mesures fiche={fiche} />
    {e && <div className={styles.criteres}><p className={styles.sousTitre}>Score · {e.poidsAppliques} points de poids sur données réelles</p>
      {e.criteres.filter(c => c.poids > 0 || c.cle === 'parc').map(c => <div key={c.cle} className={styles.critere} data-exclu={c.note == null}>
        <div><b>{c.libelle}</b><span data-qualite={c.qualite}>{QUALITE[c.qualite]}</span></div>
        <div className={styles.jauge}><i style={{ width: `${c.note ?? 0}%` }} /></div>
        <small>{c.note == null ? 'non noté · ' : `${c.note}/100 · poids ${c.poids} · `}{c.explication}</small>
      </div>)}
    </div>}
    {fiche.avertissements.length > 0 && <ul className={styles.avertissements}>{fiche.avertissements.map((a, i) => <li key={i}>{a}</li>)}</ul>}
    <p className={styles.note}>Calculé le {new Date(fiche.calculeLe).toLocaleString('fr-FR')} · stations : positions fiables seulement · milieu : {fiche.territoire.milieuSource.toLowerCase()}.</p>
  </>
}
