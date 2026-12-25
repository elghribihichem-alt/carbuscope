import { COTES } from '@/lib/cote-route'
import type { FichePoint } from '@/lib/fiche-point-types'
import { direType, SERVICES } from '@/lib/registre-terrain'
import { distance } from '@/lib/stations-carte'
import styles from './point.module.css'

export const n = (v: number) => v.toLocaleString('fr-FR')
const MILIEU: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison (hors agglomération)' }
export const MILIEU_COURT: Record<FichePoint['territoire']['milieu'], string> = { AGGLOMERATION: 'Agglomération', PERIURBAIN: 'Périurbain', LIAISON: 'Liaison' }
/** Même côté, en face, ou côté non établi (trop près du tracé). */
export const direCote = (memeCote: boolean | null) => memeCote === null ? 'côté non établi' : memeCote ? 'même côté' : 'en face'

/** Les mesures d'un point, sans jugement. Partagé avec les dossiers. */
export function Mesures({ fiche }: { fiche: FichePoint }) {
  const { route } = fiche
  return <>
    {fiche.garages && <Garages garages={fiche.garages} />}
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
    {fiche.hubs && <dl className={styles.bloc}><dt>Vos hubs</dt><dd><span>Le plus proche</span><b>{fiche.hubs.plusProche ? `${fiche.hubs.plusProche.nom} · ${distance(fiche.hubs.plusProche.distanceKm)}` : 'aucun hub enregistré'}</b></dd></dl>}
  </>
}

function Garages({ garages: g }: { garages: NonNullable<FichePoint['garages']> }) {
  return <dl className={styles.bloc}><dt>Garages et ateliers autour</dt>
    {g.proches.length ? <>{g.cercles.map(c => <dd key={c.km}><span>à {c.km} km</span><b>{c.vus} vu{c.vus > 1 ? 's' : ''} sur place{c.aVerifier > 0 && ` · ${c.aVerifier} à vérifier`}</b></dd>)}
      {g.services.length > 0 && <dd className={styles.note}>Services proposés à 3 km : {g.services.map(s => `${SERVICES[s.service].toLowerCase()} (${s.nombre})`).join(', ')}.</dd>}
      {g.proches.slice(0, 5).map(p => <dd key={`${p.lat},${p.lng}`}><span>{p.repere}<small> {direType('GARAGE', p.type)}{!p.vu && ', à vérifier'}</small></span><b>{distance(p.distanceKm)}</b></dd>)}</>
      : <dd className={styles.note}>Aucun garage relevé à 5 km. Cela ne veut pas dire qu’il n’y en a pas : ajoutez ceux que vous connaissez.</dd>}</dl>
}

export function Fiche({ fiche, titre }: { fiche: FichePoint; titre?: string }) {
  return <>
    <header className={styles.ficheTete}>
      <div><h3>{titre ?? fiche.territoire.delegation ?? 'Hors délégation'}</h3><small>{titre ? `${fiche.territoire.delegation ?? 'Hors délégation'} · ` : ''}{fiche.territoire.gouvernorat ?? '—'} · {MILIEU[fiche.territoire.milieu]}</small></div>
    </header>
    <Mesures fiche={fiche} />
    {fiche.avertissements.length > 0 && <ul className={styles.avertissements}>{fiche.avertissements.map((a, i) => <li key={i}>{a}</li>)}</ul>}
    <p className={styles.note}>Calculé le {new Date(fiche.calculeLe).toLocaleString('fr-FR')} · stations : positions fiables seulement · milieu : {fiche.territoire.milieuSource.toLowerCase()}.</p>
  </>
}
