'use client'

import { Fragment, useEffect, useState } from 'react'
import { ChevronRight, MapPin } from 'lucide-react'
import tables from '@/components/competition/competition.module.css'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { afficheDe, direConstat, ECLAIRAGES, manquesDe, ORIENTATIONS } from '@/lib/affichage'
import { adresseDe, type NomLieu } from '@/lib/affichage-exports'
import { direRegie, direStation, direTaille, doute, type Autour, type Vue } from '@/lib/campagnes'
import type { Arrivee } from '@/lib/conduite'
import { casseNomStation } from '@/lib/libelles-station'
import { distance, nombre } from '@/lib/stations-carte'
import styles from './affichage.module.css'
import { SensDeLaFace, type NoterOrientation } from './table-faces'

export type LigneParc = { vue: Vue; autour: Autour }
const jourDit = (iso: string) => iso.split('-').reverse().join('/'), kmDe = (a: Arrivee | null) => a?.km ?? 99
const TRIS = {
  lieu: { libelle: 'Lieu', f: (a: LigneParc, b: LigneParc, nom: NomLieu) => { const de = ({ vue: { panneau: p } }: LigneParc) => `${nom(p.gouvernorat)} ${nom(p.delegation)}`; return de(a).localeCompare(de(b), 'fr') } },
  notre: { libelle: 'Notre station, par la route', f: (a: LigneParc, b: LigneParc) => kmDe(a.autour.notre) - kmDe(b.autour.notre) },
  concurrent: { libelle: 'Concurrent, par la route', f: (a: LigneParc, b: LigneParc) => kmDe(a.autour.concurrent) - kmDe(b.autour.concurrent) },
  passages: { libelle: 'Passages déclarés', f: (a: LigneParc, b: LigneParc) => (b.vue.face.passages ?? -1) - (a.vue.face.passages ?? -1) },
  code: { libelle: 'Code de la face', f: (a: LigneParc, b: LigneParc) => a.vue.face.code.localeCompare(b.vue.face.code, 'fr', { numeric: true }) },
}
const parCode = TRIS.code.f
/** Tant que personne n'a relevé l'orientation, une distance reste à confirmer : elle est précédée de « ≈ ». */
export const direDistance = (a: Arrivee, v: Vue) => `${doute(v) ? '≈ ' : ''}${distance(a.km)}${doute(v) === 2 ? '' : a.droite ? ', à droite' : ', à gauche'}`

/** Tout le parc, une ligne par face : c'est la face qui se loue. */
export function TableauParc({ lignes, nom, socle, calcul, deplie, deplier, voir, noter }: { lignes: LigneParc[]; nom: NomLieu; socle: boolean; calcul: boolean; deplie: string | null; deplier: (cle: string | null) => void; voir: (panneauId: string) => void; noter?: NoterOrientation }) {
  const [tri, setTri] = useState<keyof typeof TRIS>('lieu'), triees = [...lignes].sort((a, b) => TRIS[tri].f(a, b, nom) || parCode(a, b))
  // En revenant de la carte, la ligne du panneau choisi est mise sous les yeux.
  useEffect(() => { if (deplie) document.getElementById(`face-${deplie}`)?.scrollIntoView({ block: 'center' }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const station = (a: Arrivee | null, l: LigneParc, dire: (x: Arrivee) => string) => calcul ? <small>Calcul du trajet…</small> : !l.autour.route ? <small>Route non connue</small> : a ? <>{dire(a)}<small>{direDistance(a, l.vue)}</small></> : <small>Aucune à 8 km</small>
  if (!lignes.length) return <p className={tables.empty}>Aucune face dans cette sélection.</p>
  const colonnes = ['Face', 'Régie et format', 'Adresse', 'Regarde vers', 'Éclairage', 'Passages déclarés / jour', ...(socle ? ['À relever'] : ['Notre station, par la route', 'Concurrent, par la route', 'Vu affiché'])]
  return <>
    <div className={tables.tableTools}><span className={tables.help}>{socle ? 'Ouvrez une ligne pour lire le trajet du conducteur.' : 'Ouvrez une ligne pour lire le trajet du conducteur. « ≈ » : orientation à relever, la distance est à confirmer.'}</span><label>Classer par<select value={tri} onChange={e => setTri(e.target.value as keyof typeof TRIS)}>{Object.entries(TRIS).filter(([k]) => !socle || !['notre', 'concurrent'].includes(k)).map(([k, t]) => <option key={k} value={k}>{t.libelle}</option>)}</select></label></div>
    <div className={`${tables.scroll} ${styles.parc}`}><table className={tables.table}><thead><tr><th aria-label="Développer" />{colonnes.map(t => <th key={t} scope="col">{t}</th>)}<th aria-label="Carte" /></tr></thead>
      <tbody>{triees.map(l => { const { vue: v } = l, { panneau: p, face: f } = v, ici = deplie === v.cle, vu = afficheDe(p, f.id), manques = manquesDe(f); return <Fragment key={v.cle}><tr id={`face-${v.cle}`} data-expanded={ici}>
        <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${f.code}`} aria-expanded={ici} onClick={() => deplier(ici ? null : v.cle)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
        <td><strong style={{ whiteSpace: 'nowrap' }}>{f.code}</strong>{p.code !== f.code && <small>{p.code}</small>}</td><td>{direRegie(p.regie)}<small>{direTaille(v.format)}</small></td><td>{p.repere}<small>{[nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', ')}</small></td>
        <td>{f.orientation ? ORIENTATIONS[f.orientation] : 'À relever'}{(f.parNous || f.direction) && <small>{[f.parNous && 'noté par vous', f.direction && `conducteurs vers ${f.direction}`].filter(Boolean).join(', ')}</small>}</td><td>{f.eclairage ? ECLAIRAGES[f.eclairage] : 'À relever'}</td><td className={tables.nombre}>{f.passages === null ? '—' : nombre(f.passages)}</td>
        {socle ? <td>{manques.join(', ') || 'Complet'}</td> : <><td>{station(l.autour.notre, l, a => casseNomStation(a.station.name))}</td><td>{station(l.autour.concurrent, l, a => direStation(a.station))}</td><td>{vu ? <>{direConstat(vu)}<small>le {jourDit(vu.le)}</small></> : '—'}</td></>}
        <td><Button size="icon" variant="ghost" aria-label={`Voir ${f.code} sur la carte`} title="Voir sur la carte" onClick={() => voir(p.id)}><MapPin /></Button></td>
      </tr>{ici && <tr className={tables.nested}><td colSpan={colonnes.length + 2}><div className={styles.nid}>
        <section><h3>Ce que rencontre le conducteur</h3>{calcul ? <p>Calcul du trajet…</p> : <SensDeLaFace vue={v} noter={noter} />}</section>
        <section><h3>Stations autour, par la route</h3><StationsAutour autour={l.autour} vue={v} calcul={calcul} /></section>
        <section><h3>Le panneau</h3><p>{adresseDe(p, nom)}</p>{f.basM !== null && <p>Bas du panneau à {nombre(f.basM, 1)} m.</p>}<p>{manques.length ? `À relever : ${manques.join(', ')}.` : 'Relevé complet.'}</p><p className={page.aide}>{p.origine === 'COMMUN' ? 'Référentiel commun, vu de toutes les enseignes.' : 'Repéré par votre enseigne, visible chez vous seulement.'}</p></section>
      </div></td></tr>}</Fragment> })}</tbody></table></div>
  </>
}
/** Les cinq premières stations que la route permet d'atteindre, toutes enseignes. */
export function StationsAutour({ autour, vue, calcul, etroit = false }: { autour: Autour; vue: Vue; calcul: boolean; /** Dans la fiche de la carte. */ etroit?: boolean }) {
  if (calcul) return <p className={page.aide}>Calcul du trajet…</p>
  if (!autour.route) return <p className={page.aide}>Ce panneau n’est pas au bord d’une route connue.</p>
  if (!autour.stations.length) return <p className={page.aide}>Aucune station à moins de 8 km par la route.</p>
  if (etroit) return <><ul className={page.liste}>{autour.stations.slice(0, 5).map(a => <li key={a.station.id} className={page.axe} style={{ display: 'flex', gap: 10, padding: '5px 0' }}><span>{direStation(a.station)}</span><b>{direDistance(a, vue)}</b></li>)}</ul>{doute(vue) === 2 && <p className={page.aide}>≈ : orientation inconnue, la plus courte des deux directions.</p>}</>
  return <><table className={tables.trouStations}><thead><tr>{['Station', 'Par la route', ...(doute(vue) === 2 ? [] : ['Côté'])].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{autour.stations.slice(0, 5).map(a => <tr key={a.station.id} data-reference={a.station.own}><td>{direStation(a.station)}</td><td className={tables.nombre}>{doute(vue) ? '≈ ' : ''}{distance(a.km)}</td>{doute(vue) < 2 && <td>{a.droite ? 'Droite' : 'Gauche'}</td>}</tr>)}</tbody></table>
    {doute(vue) === 2 && <p className={page.aide}>Orientation inconnue : la plus courte des deux directions.</p>}</>
}
