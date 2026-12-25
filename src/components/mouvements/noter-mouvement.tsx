'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { ENSEIGNES, ETAT_JOURNAL, noteStationSchema, nouveauSchema, ORDRE, SOURCES, surStation, TYPES, type Nouveau, type Source, type TypeMouvement } from '@/lib/mouvements'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import { lirePosition, type Point, type StationCarte } from '@/lib/stations-carte'
import { envoyer } from './envoyer'

const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const MAX = 40
export type Depart = { id: string; version: number } & Nouveau

/** Une station du référentiel : son journal. Une station pas encore recensée : une position. */
export function NoterMouvement({ depart, enseigne, stations, station, point, droits, nom, onType, onStation, onPoint, onFermer, onFait }: {
  depart: Depart | null; enseigne: string; stations: StationCarte[]; station: StationCarte | null; point: Point | null; droits: { noterStation: boolean; noterNouvelle: boolean }; nom: (code: string) => string
  /** Ce que la carte attend : une station à choisir, ou un point à placer. */
  onType: (mode: 'STATION' | 'POINT') => void; onStation: (s: StationCarte | null) => void; onPoint: (p: Point) => void; onFermer: () => void; onFait: (dit: string) => Promise<void>
}) {
  const permis = ORDRE.filter(t => depart ? !surStation(t) : surStation(t) ? droits.noterStation : droits.noterNouvelle)
  const [type, setType] = useState<TypeMouvement>(depart?.type ?? permis[0]), [marque, setMarque] = useState<string>(depart?.enseigne ?? ''), [recherche, setRecherche] = useState(''), [position, setPosition] = useState('')
  const [repere, setRepere] = useState(depart?.repere ?? ''), [le, setLe] = useState(depart?.le ?? aujourdhui()), [source, setSource] = useState<Source>(depart?.source ?? 'TERRAIN'), [note, setNote] = useState(depart?.note ?? ''), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const existante = surStation(type)
  const trouvees = useMemo(() => { const mots = cle(recherche).split(/\s+/).filter(Boolean), nomme = (s: StationCarte) => mots.filter(m => cle(s.name).includes(m)).length; return mots.length ? stations.filter(s => { const t = cle(`${s.name} ${s.brandName} ${s.code} ${nom(s.delegation ?? '')} ${nom(s.gouvernorat)}`); return mots.every(m => t.includes(m)) }).sort((a, b) => nomme(b) - nomme(a) || a.name.localeCompare(b.name, 'fr')).slice(0, MAX) : [] }, [recherche, stations, nom])
  function choisir(t: TypeMouvement) { setType(t); setErreur(''); if (surStation(t) || existante) setMarque(''); onType(surStation(t) ? 'STATION' : 'POINT') }
  function coller(t: string) { setPosition(t); const p = lirePosition(t); if (p) { onPoint(p); setErreur('') } else if (/goo\.gl/i.test(t)) setErreur('Ce lien court ne contient pas la position. Ouvrez-le, puis copiez les coordonnées.') }
  async function enregistrer(e: FormEvent) {
    e.preventDefault(); setErreur('')
    let action: () => Promise<unknown>
    if (existante) {
      if (!station) { setErreur('Choisissez la station, sur la carte ou par son nom.'); return }
      if (type === 'REPRISE' && !marque) { setErreur('Choisissez l’enseigne qui reprend la station.'); return }
      const lu = noteStationSchema.safeParse({ le, source, note })
      if (!lu.success) { setErreur(lu.error.issues[0].message); return }
      action = () => envoyer(`/api/stations/${encodeURIComponent(station.id)}/evenements`, 'POST', { status: ETAT_JOURNAL[type], occurredOn: le, source, note: lu.data.note, ...(type === 'REPRISE' ? { newBrandSlug: marque } : {}) })
    } else {
      const lu = nouveauSchema.safeParse({ type, enseigne: marque || null, repere, note, le, source, point: point ?? undefined })
      if (!lu.success) { setErreur(lu.error.issues[0].message); return }
      action = () => depart ? envoyer('/api/mouvements', 'PATCH', { action: 'FICHE', id: depart.id, version: depart.version, data: lu.data }) : envoyer('/api/mouvements', 'POST', lu.data)
    }
    setOccupe(true)
    try { await action(); await onFait(depart ? 'Mouvement modifié.' : 'Mouvement noté.') } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.'); setOccupe(false) }
  }
  return <form className={styles.saisie} onSubmit={enregistrer} noValidate>
    <header className={styles.fiche}><div><p>Visible par {enseigne} seulement</p><h2>{depart ? 'Modifier le mouvement' : 'Noter un mouvement'}</h2></div><Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onFermer}><X /></Button></header>
    <label>Que s’est-il passé ?<select value={type} onChange={e => choisir(e.target.value as TypeMouvement)}>{permis.map(t => <option key={t} value={t}>{TYPES[t].libelle}</option>)}</select></label>
    {existante ? <>
      {station ? <div className={styles.placer}><span><strong>{station.name}</strong><br /><small>{station.brandName} · {[nom(station.delegation ?? ''), nom(station.gouvernorat)].filter(Boolean).join(', ')}</small></span><Button type="button" size="sm" variant="outline" onClick={() => { onStation(null); setRecherche('') }}>Changer</Button></div>
        : <><label>Quelle station ?<input type="search" value={recherche} placeholder="Nom, enseigne ou lieu" onChange={e => setRecherche(e.target.value)} /></label>
          {trouvees.length > 0 ? <ul className={styles.liste} style={{ maxHeight: 220, overflow: 'auto' }}>{trouvees.map(s => <li key={s.id}><button type="button" onClick={() => onStation(s)}><i style={{ background: s.brandColor }} /><span>{s.name}<small>{s.brandName} · {nom(s.delegation ?? '') || nom(s.gouvernorat)}</small></span></button></li>)}</ul>
            : <p className={styles.aide}>{recherche.trim() ? 'Aucune station de ce nom.' : 'Écrivez son nom, ou cliquez dessus sur la carte.'}</p>}</>}
      {type === 'REPRISE' && <label>Enseigne qui la reprend<select value={marque} onChange={e => setMarque(e.target.value)}><option value="">Choisir…</option>{ENSEIGNES.filter(b => b !== station?.brandSlug).map(b => <option key={b} value={b}>{NETWORK_BRANDS[b]}</option>)}</select></label>}
      <p className={styles.aide}>Le mouvement s’ajoute au journal de la station et change son état dans votre espace. Le référentiel commun ne change pas.</p>
    </> : <>
      <label>Position copiée<input value={position} placeholder="35.674684, 10.094902" onChange={e => coller(e.target.value)} /></label>
      <p className={styles.placer}><MapPin className="h-4 w-4" aria-hidden /><small>{point ? `${point[1].toFixed(6)}, ${point[0].toFixed(6)}` : 'Ou cliquez à l’endroit exact sur la carte.'}</small></p>
      <label>Repère<input maxLength={120} value={repere} placeholder="Route de Sousse, après le pont" onChange={e => setRepere(e.target.value)} /></label>
      <label>Enseigne<select value={marque} onChange={e => setMarque(e.target.value)}><option value="">Pas encore connue</option>{ENSEIGNES.map(b => <option key={b} value={b}>{NETWORK_BRANDS[b]}</option>)}</select></label>
      <p className={styles.aide}>Elle n’entre dans aucun calcul tant que BLACK BARIL ne l’a pas ajoutée au référentiel. Vous pourrez la proposer.</p>
    </>}
    <div className={styles.paire}><label>Constaté le<input type="date" max={aujourdhui()} value={le} onChange={e => setLe(e.target.value)} /></label>
      <label>Source<select value={source} onChange={e => setSource(e.target.value as Source)}>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
    <label>Note (facultatif)<textarea maxLength={300} value={note} placeholder="Ce qui a été vu. Jamais de nom, de téléphone ni de plaque." onChange={e => setNote(e.target.value)} /></label>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" variant="outline" onClick={onFermer} disabled={occupe}>Annuler</Button><Button type="submit" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
