'use client'

import { Fragment, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, MapPin, Minus, Plus } from 'lucide-react'
import tables from '@/components/competition/competition.module.css'
import { Button } from '@/components/ui/button'
import { manquesDe, ORIENTATIONS, type Orientation } from '@/lib/affichage'
import { adresseDe, dt, type NomLieu } from '@/lib/affichage-exports'
import { AVIS, avisSens, direRegie, direSens, direStation, direTaille, sensUtiles, type Avis, type Vue } from '@/lib/campagnes'
import { opposee } from '@/lib/conduite'
import { casseNomStation } from '@/lib/libelles-station'
import { distance, nombre } from '@/lib/stations-carte'
import styles from './affichage.module.css'
import { teinteAvis } from './ou-va-largent'

export const PastilleAvis = ({ avis }: { avis: Avis }) => <span className={styles.avis} style={teinteAvis(avis)}>{AVIS[avis].libelle}</span>
export type NoterOrientation = (v: Vue, orientation: Orientation | null) => void
const RANG: Avis[] = ['DIRECTE', 'TRAVERSER', 'DETOUR', 'CONCURRENT', 'A_CONFIRMER', 'HORS_ROUTE', 'LOIN', 'AUCUNE']
/** Sans orientation : la rencontre du sens probable, sinon la plus proche des deux, pour classer sans rien affirmer. */
const kmDe = (v: Vue) => Math.min(...sensUtiles(v).map(s => s.notre?.km ?? 99), 99)
const TRIS = {
  avis: { libelle: 'Avis, puis distance', f: (a: Vue, b: Vue) => RANG.indexOf(a.avis) - RANG.indexOf(b.avis) || kmDe(a) - kmDe(b) },
  km: { libelle: 'Distance par la route', f: (a: Vue, b: Vue) => kmDe(a) - kmDe(b) },
  passages: { libelle: 'Passages déclarés', f: (a: Vue, b: Vue) => (b.face.passages ?? -1) - (a.face.passages ?? -1) },
  code: { libelle: 'Code de la face', f: (a: Vue, b: Vue) => a.face.code.localeCompare(b.face.code, 'fr', { numeric: true }) },
}
const PAGE = 15

/** Ce que rencontre le conducteur, et, quand personne ne l'a relevée, le moyen de dire vers où la face regarde. */
export function SensDeLaFace({ vue, noter }: { vue: Vue; noter?: NoterOrientation }) {
  const { face, sens } = vue
  return <>
    {!sens.length && <p>{face.orientation ? 'Aucune grande route que cette face regarde à moins de 70 m.' : 'Ce panneau n’est pas au bord d’une grande route connue.'} Le trajet du conducteur ne peut pas être calculé.</p>}
    {sens.map(s => <p key={s.vers}><strong>Vers {ORIENTATIONS[s.vers]}{face.orientation ? '' : s === vue.probable ? `, sens probable${face.direction ? ` : la régie écrit « ${face.direction} »` : ', déduit de l’autre face'}` : ', si la face est vue dans ce sens'}.</strong> {direSens(s)}{!face.orientation && noter && <><br /><Button size="sm" variant="outline" onClick={() => noter(vue, opposee(s.vers))}>La face est vue dans ce sens</Button></>}</p>)}
    {face.orientation && <p>La face regarde vers {ORIENTATIONS[face.orientation]}{face.parNous && <>, noté par votre enseigne{noter && <> · <button type="button" className="underline" onClick={() => noter(vue, null)}>Effacer</button></>}</>}.</p>}
  </>
}

export type LigneFace = { vue: Vue; prix: number | null; cout: number | null }
/** Tableau des faces, une ligne imbriquée par face. `prix` : une cellule de saisie pour une campagne, du texte ailleurs. */
export function TableFaces({ lignes, nom, retenues, choisie, saisirPrix, basculer, voir, noter, vide }: {
  lignes: LigneFace[]; nom: NomLieu; retenues: Set<string>; choisie: string | null; saisirPrix?: (v: Vue, prix: number | null) => ReactNode; basculer?: (v: Vue) => void; voir: (v: Vue) => void; noter?: NoterOrientation; vide: string
}) {
  const [ouvert, setOuvert] = useState<string | null>(null), [tri, setTri] = useState<keyof typeof TRIS>('avis'), [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(lignes.length / PAGE)), p = Math.min(page, pages - 1), triees = [...lignes].sort((a, b) => TRIS[tri].f(a.vue, b.vue) || TRIS.code.f(a.vue, b.vue))
  if (!lignes.length) return <p className={tables.empty}>{vide}</p>
  return <>
    <div className={tables.tableTools}><span className={tables.help}>{nombre(lignes.length)} face{lignes.length > 1 ? 's' : ''}. Ouvrez une ligne pour lire le trajet du conducteur.</span><label>Classer par<select value={tri} onChange={e => { setTri(e.target.value as keyof typeof TRIS); setPage(0) }}>{Object.entries(TRIS).map(([k, t]) => <option key={k} value={k}>{t.libelle}</option>)}</select></label></div>
    <div className={tables.scroll}><table className={tables.table}><thead><tr><th aria-label="Développer" />{['Face', 'Régie et format', 'Adresse', 'Avis', 'Notre station, par la route', 'Avant nous', 'Passages déclarés / jour', '7 jours, HT', ...(lignes[0].cout === null ? [] : ['Coût HT'])].map(t => <th key={t} scope="col">{t}</th>)}<th aria-label="Actions" /></tr></thead>
      <tbody>{triees.slice(p * PAGE, (p + 1) * PAGE).map(({ vue: v, prix, cout }) => { const ici = ouvert === v.cle, manques = manquesDe(v.face), dedans = retenues.has(v.cle); return <Fragment key={v.cle}><tr data-expanded={ici || choisie === v.cle}>
        <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${v.face.code}`} aria-expanded={ici} onClick={() => setOuvert(ici ? null : v.cle)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
        <td><strong>{v.face.code}</strong><small>{v.panneau.code}</small></td><td>{direRegie(v.regie)}<small>{direTaille(v.format)}</small></td><td style={{ minWidth: 190 }}>{v.panneau.repere}<small>{[nom(v.panneau.delegation), nom(v.panneau.gouvernorat)].filter(Boolean).join(', ')}</small></td>
        <td><PastilleAvis avis={v.avis} /></td>
        <td>{v.avis === 'A_CONFIRMER' ? <Selon vue={v} /> : v.sens[0]?.notre ? <>{casseNomStation(v.sens[0].notre.station.name)}<small>{distance(v.sens[0].notre.km)}, {v.sens[0].notre.droite ? 'à droite' : 'à gauche'}</small></> : '—'}</td>
        <td>{v.avis === 'A_CONFIRMER' ? '—' : v.sens[0]?.avant.map(a => a.station.brandName).filter((x, i, l) => l.indexOf(x) === i).join(', ') || '—'}</td>
        <td className={tables.nombre}>{v.face.passages === null ? '—' : nombre(v.face.passages)}</td><td className={tables.nombre}>{saisirPrix ? saisirPrix(v, prix) : prix === null ? 'À saisir' : dt(prix)}</td>{cout !== null && <td className={tables.nombre} style={{ whiteSpace: 'nowrap' }}>{dt(cout)}</td>}
        <td><span className={styles.groupe} style={{ flexWrap: 'nowrap' }}><Button size="sm" variant="ghost" aria-label={`Voir ${v.face.code} dans le simulateur`} title="Voir dans le simulateur" onClick={() => voir(v)}><MapPin aria-hidden /></Button>{basculer && <Button size="sm" variant="outline" onClick={() => basculer(v)}>{dedans ? <Minus aria-hidden /> : <Plus aria-hidden />}{dedans ? 'Retirer' : 'Ajouter'}</Button>}</span></td>
      </tr>{ici && <tr className={tables.nested}><td colSpan={cout === null ? 10 : 11}><div className={styles.nid}>
        <section><h3>Ce que rencontre le conducteur</h3><SensDeLaFace vue={v} noter={noter} /></section>
        <section><h3>Les stations sur son chemin</h3>{v.sens.some(s => s.avant.length || s.notre) ? <table className={tables.trouStations}><thead><tr>{[...(v.sens.length > 1 ? ['Sens'] : []), 'Station', 'Par la route', 'Côté'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{v.sens.flatMap(s => [...s.avant, ...(s.notre ? [s.notre] : [])].map(a => <tr key={`${s.vers}${a.station.id}`} data-reference={a.station.own}>{v.sens.length > 1 && <td>{s.vers}</td>}<td>{direStation(a.station)}</td><td className={tables.nombre}>{distance(a.km)}</td><td>{a.droite ? 'Droite' : 'Gauche'}</td></tr>))}</tbody></table> : <p>Aucune station connue dans les premiers kilomètres.</p>}</section>
        <section><h3>Le panneau</h3><p>{adresseDe(v.panneau, nom)}</p><p>{manques.length ? `À relever : ${manques.join(', ')}.` : 'Relevé complet.'}</p></section>
      </div></td></tr>}</Fragment> })}</tbody></table></div>
    {pages > 1 && <div className={tables.pagination}><span>Page {p + 1} / {pages}</span><Button variant="outline" size="sm" disabled={!p} aria-label="Page précédente" onClick={() => setPage(p - 1)}><ChevronLeft /></Button><Button variant="outline" size="sm" disabled={p + 1 >= pages} aria-label="Page suivante" onClick={() => setPage(p + 1)}><ChevronRight /></Button></div>}
  </>
}
const Selon = ({ vue }: { vue: Vue }) => vue.sens.some(s => s.notre) ? <><small style={{ display: 'block' }}>{vue.probable ? 'Sens probable :' : 'Selon le sens :'}</small>{sensUtiles(vue).map(s => <span key={s.vers} style={{ display: 'block' }}>Vers {s.vers} : {s.notre ? `${casseNomStation(s.notre.station.name)}, ${distance(s.notre.km)}${avisSens(s) === 'CONCURRENT' ? ', un concurrent avant' : ''}` : 'aucune'}</span>)}</> : <>—</>
