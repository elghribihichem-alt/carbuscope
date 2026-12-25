'use client'

import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { direEtat, ORDRE_ETATS, PRODUITS, REGISTRES, SCHEMAS, type Etat, type Registre, type SaisieReleve } from '@/lib/registre-terrain'
import { lirePosition, type Point } from '@/lib/stations-carte'
import { aujourdhui } from './outils'

type Produit = keyof typeof PRODUITS
const nombre = (t: string) => t.trim() === '' ? null : Number(t.replace(/\s/g, '').replace(',', '.'))

export function ReleveEditor({ registre, depart, onAnnuler, onEnregistrer }: { registre: Registre; depart: Etat; onAnnuler: () => void; onEnregistrer: (releve: SaisieReleve, point: Point | null) => Promise<void> }) {
  const [etat, setEtat] = useState<Etat>(depart), [le, setLe] = useState(aujourdhui), [source, setSource] = useState(''), [note, setNote] = useState(''), [position, setPosition] = useState('')
  const [produits, setProduits] = useState<Partial<Record<Produit, string>>>({}), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const point = etat === 'VU' && position.trim() ? lirePosition(position) : null
    if (etat === 'VU' && position.trim() && !point) { setErreur('Position illisible. Exemple : 35.674684, 10.094902.'); return }
    const lu = SCHEMAS[registre].releve.safeParse({ etat, le, source, note, produits: etat !== 'VU' ? [] : (Object.keys(produits) as Produit[]).map(p => ({ produit: p, prixMillimes: nombre(produits[p]!) })) })
    if (!lu.success) { const m = lu.error.issues[0].message; setErreur(/NaN|expected/i.test(m) ? 'Un nombre est illisible.' : m); return }
    setOccupe(true); setErreur('')
    try { await onEnregistrer(lu.data, point) } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.'); setOccupe(false) }
  }
  return <form className={styles.saisie} style={{ width: '100%', padding: 0 }} onSubmit={enregistrer} noValidate>
    <h3>Nouveau relevé</h3>
    <div className={styles.paire}><label>Constat<select value={etat} onChange={e => setEtat(e.target.value as Etat)}>{ORDRE_ETATS.map(k => <option key={k} value={k}>{direEtat(registre, k).libelle}</option>)}</select></label>
      <label>Date<input type="date" max={aujourdhui()} value={le} onChange={e => setLe(e.target.value)} /></label></div>
    <label>Source (facultatif)<input maxLength={120} value={source} placeholder="Passage, enquêteur, en ligne…" onChange={e => setSource(e.target.value)} /></label>
    {etat === 'VU' && <><label>Position relevée sur place (conseillé)<input value={position} placeholder="35.674684, 10.094902" onChange={e => setPosition(e.target.value)} /></label>
      <p className={styles.aide}>Elle remplace la position du repérage.</p>
      {REGISTRES[registre].produits && <><p>Produits vendus (facultatif)</p><div className={styles.couches}>{(Object.keys(PRODUITS) as Produit[]).map(p => <label key={p}><input type="checkbox" checked={produits[p] !== undefined} onChange={e => setProduits(v => { const { [p]: _p, ...reste } = v; return e.target.checked ? { ...reste, [p]: '' } : reste })} />{PRODUITS[p]}</label>)}</div>
      {(Object.keys(produits) as Produit[]).map(p => <label key={p}>{PRODUITS[p]}, prix en millimes par litre<input inputMode="numeric" value={produits[p]} placeholder="Si relevé" onChange={e => setProduits(v => ({ ...v, [p]: e.target.value }))} /></label>)}</>}</>}
    <label>Note (facultatif)<textarea maxLength={300} value={note} placeholder="Ce qui a été vu. Jamais de nom, de téléphone ni de plaque." onChange={e => setNote(e.target.value)} /></label>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={onAnnuler}>Annuler</Button><Button type="submit" size="sm" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer le relevé'}</Button></footer>
  </form>
}
