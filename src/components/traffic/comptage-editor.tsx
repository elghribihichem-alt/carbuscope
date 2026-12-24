'use client'

import { useState, type FormEvent } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { comptageSchema, NATURES, type Comptage, type Nature, type Point } from '@/lib/comptages-routiers'
import styles from '@/components/shell/carte-fiche.module.css'

export type Saisie = {
  fiche?: { id: string; version: number }
  nature: Nature; axe: string; lieu: string; point: Point | null; annee: string; vehicules: string; poidsLourds: string; source: string; url: string; note: string
}
export const saisieVide = (depart: Partial<Saisie> = {}): Saisie => ({ nature: 'COMPTAGE', axe: '', lieu: '', point: null, annee: String(new Date().getFullYear()), vehicules: '', poidsLourds: '', source: '', url: '', note: '', ...depart })
export const saisieDepuis = (c: Comptage): Saisie => ({
  fiche: { id: c.id, version: c.version }, nature: c.nature, axe: c.axe, lieu: c.lieu, point: c.point, annee: String(c.annee), vehicules: String(c.vehicules),
  poidsLourds: c.poidsLourds === null ? '' : String(c.poidsLourds), source: c.source, url: c.url, note: c.note,
})
/** « 45 000 » et « 3,8 » sont acceptés. */
const lire = (texte: string) => texte.trim() === '' ? NaN : Number(texte.replace(/\s/g, '').replace(',', '.'))

export function ComptageEditor({ saisie, axes, enseigne, placement, onChange, onPlacer, onFermer, onEnregistre }: {
  saisie: Saisie; axes: string[]; enseigne: string; placement: boolean
  onChange: (saisie: Saisie) => void; onPlacer: () => void; onFermer: () => void; onEnregistre: () => Promise<void>
}) {
  const [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState('')
  const mettre = (patch: Partial<Saisie>) => onChange({ ...saisie, ...patch })
  const hypothese = saisie.nature === 'HYPOTHESE'
  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    if (!saisie.point) { setErreur('Placez le point sur la carte.'); return }
    const { fiche, ...champs } = saisie
    const lu = comptageSchema.safeParse({ ...champs, annee: lire(champs.annee), vehicules: lire(champs.vehicules), poidsLourds: champs.poidsLourds.trim() ? lire(champs.poidsLourds) : null })
    if (!lu.success) {
      const { path, message } = lu.error.issues[0], attendu: Record<string, string> = { vehicules: 'Véhicules par jour : nombre entier attendu.', annee: 'Année attendue sur quatre chiffres.', poidsLourds: 'Poids lourds : pourcentage entre 0 et 100.' }
      setErreur(/^Invalid|^Too/.test(message) ? attendu[String(path[0])] ?? 'Vérifiez les champs de la fiche.' : message)
      return
    }
    setOccupe(true); setErreur('')
    try {
      const r = await fetch('/api/traffic', { method: fiche ? 'PATCH' : 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: lu.data, ...(fiche ? { fiche } : {}) }) })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Enregistrement indisponible.')
      await onEnregistre()
    } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  return <form className={styles.saisie} onSubmit={enregistrer}>
    <header className={styles.fiche}><div><p>{saisie.fiche ? 'Modification' : 'Nouvelle fiche'} · visible par {enseigne} seulement</p><h2>{NATURES[saisie.nature]}</h2></div>
      <Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onFermer}><X /></Button></header>
    <div role="group" aria-label="Nature de la fiche" className={styles.natures}>{(Object.keys(NATURES) as Nature[]).map(n =>
      <Button key={n} type="button" size="sm" variant={saisie.nature === n ? 'default' : 'outline'} aria-pressed={saisie.nature === n} onClick={() => mettre({ nature: n })}>{NATURES[n]}</Button>)}</div>
    <p className={styles.aide}>{hypothese ? 'Une supposition pour simuler. Elle reste signalée comme hypothèse partout, et votre enseigne en est responsable.' : 'Un nombre mesuré, avec sa source. Votre enseigne en est responsable.'}</p>
    <div className={styles.placer}><Button type="button" size="sm" variant={placement ? 'default' : 'outline'} aria-pressed={placement} onClick={onPlacer}><MapPin aria-hidden />{saisie.point ? 'Déplacer le point' : 'Placer sur la carte'}</Button>
      <small>{saisie.point ? `${saisie.point[1].toFixed(5)}, ${saisie.point[0].toFixed(5)}` : 'Aucun point'}</small></div>
    <div className={styles.paire}>
      <label>Axe<input required list="trafic-axes" maxLength={12} value={saisie.axe} placeholder="RN1" onChange={e => mettre({ axe: e.target.value })} /></label>
      <label>Année<input required inputMode="numeric" value={saisie.annee} onChange={e => mettre({ annee: e.target.value })} /></label>
    </div>
    <datalist id="trafic-axes">{axes.map(a => <option key={a} value={a} />)}</datalist>
    <label>Lieu ou poste<input required maxLength={120} value={saisie.lieu} placeholder="PK 12, sortie de Msaken" onChange={e => mettre({ lieu: e.target.value })} /></label>
    <div className={styles.paire}>
      <label>Véhicules par jour<input required inputMode="numeric" value={saisie.vehicules} placeholder="Tous véhicules, 2 sens" onChange={e => mettre({ vehicules: e.target.value })} /></label>
      <label>Poids lourds (%)<input inputMode="decimal" value={saisie.poidsLourds} placeholder="Si connu" onChange={e => mettre({ poidsLourds: e.target.value })} /></label>
    </div>
    <label>Source{hypothese ? ' (facultative)' : ''}<input required={!hypothese} maxLength={240} value={saisie.source} placeholder={hypothese ? 'D’où vient cette idée' : 'Qui a compté, et comment'} onChange={e => mettre({ source: e.target.value })} /></label>
    <label>Lien (facultatif)<input type="url" value={saisie.url} onChange={e => mettre({ url: e.target.value })} /></label>
    <label>Précisions (facultatif)<textarea maxLength={300} value={saisie.note} onChange={e => mettre({ note: e.target.value })} /></label>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" variant="outline" onClick={onFermer} disabled={occupe}>Annuler</Button><Button type="submit" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
