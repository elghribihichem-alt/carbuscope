'use client'

import { useState, type FormEvent } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { OBJETS, ORIGINES, SCHEMAS, TITRES, type Demande, type Dossier } from '@/lib/demandes-terrain'
import type { ObjectifPoint } from '@/lib/fiche-point-types'
import { ORDRE_SERVICES, SERVICES } from '@/lib/registre-terrain'
import { lirePosition, type Point } from '@/lib/stations-carte'
import { aujourdhui, ecrireNombre, lireNombre } from './outils'

export type Saisie = Omit<Dossier, 'point' | 'surfaceM2' | 'facadeM' | 'profondeurM'> & { numero?: string; version?: number; point: Point | null; surfaceM2: string; facadeM: string; profondeurM: string }
export const saisieVide = (objet: ObjectifPoint, depart: Partial<Saisie> = {}): Saisie => ({ demandeur: '', telephone: '', lieu: '', point: null, surfaceM2: '', facadeM: '', profondeurM: '', activite: 'A_PRECISER', services: [], titre: 'A_PRECISER', origine: objet === 'hub' ? 'TERRAIN' : 'SIEGE', recueLe: aujourdhui(), note: '', ...depart })
export const saisieDepuis = (d: Demande): Saisie => ({
  numero: d.numero, version: d.version, demandeur: d.demandeur, telephone: d.telephone, lieu: d.lieu, point: d.point, surfaceM2: ecrireNombre(d.surfaceM2), facadeM: ecrireNombre(d.facadeM), profondeurM: ecrireNombre(d.profondeurM), activite: d.activite, services: d.services, titre: d.titre, origine: d.origine, recueLe: d.recueLe, note: d.note,
})

export function DemandeEditor({ objet, saisie, enseigne, placement, onChange, onPlacer, onFermer, onEnregistrer }: {
  objet: ObjectifPoint; saisie: Saisie; enseigne: string; placement: boolean
  onChange: (s: Saisie) => void; onPlacer: () => void; onFermer: () => void; onEnregistrer: (d: Dossier) => Promise<void>
}) {
  const { mots, activites, prevu } = OBJETS[objet], hub = objet === 'hub'
  const [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState(''), [position, setPosition] = useState('')
  const mettre = (patch: Partial<Saisie>) => onChange({ ...saisie, ...patch })
  function lireColle(texte: string) {
    setPosition(texte); setErreur('')
    const point = lirePosition(texte)
    if (point) mettre({ point })
    else if (/goo\.gl/i.test(texte)) setErreur('Ce lien court ne contient pas la position. Ouvrez-le, puis copiez l’adresse complète ou les coordonnées.')
  }
  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const { numero: _n, version: _v, ...champs } = saisie
    const lu = SCHEMAS[objet].dossier.safeParse({ ...champs, point: champs.point ?? undefined, surfaceM2: lireNombre(champs.surfaceM2), facadeM: lireNombre(champs.facadeM), profondeurM: lireNombre(champs.profondeurM) })
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setOccupe(true); setErreur('')
    try { await onEnregistrer(lu.data) } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  return <form className={styles.saisie} onSubmit={enregistrer} noValidate>
    <header className={styles.fiche}><div><p>{saisie.numero ? 'Modification' : mots.nouveau} · visible par {enseigne} seulement</p><h2>{saisie.numero ?? mots.saisie}</h2></div>
      <Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onFermer}><X /></Button></header>
    <label>Position copiée depuis Google Maps<input value={position} placeholder="36.713018, 10.370261, ou le lien complet" onChange={e => lireColle(e.target.value)} /></label>
    <div className={styles.placer}><Button type="button" size="sm" variant={placement ? 'default' : 'outline'} aria-pressed={placement} onClick={onPlacer}><MapPin aria-hidden />{saisie.point ? 'Déplacer sur la carte' : 'Placer sur la carte'}</Button>
      <small>{saisie.point ? `${saisie.point[1].toFixed(6)}, ${saisie.point[0].toFixed(6)}` : 'Aucune position'}</small></div>
    <label>Emplacement<input maxLength={160} value={saisie.lieu} placeholder="Sortie de Msaken, route de Kairouan" onChange={e => mettre({ lieu: e.target.value })} /></label>
    <label>{mots.demandeur}<input maxLength={120} value={saisie.demandeur} onChange={e => mettre({ demandeur: e.target.value })} /></label>
    <div className={styles.paire}>
      <label>Téléphone<input inputMode="tel" maxLength={30} value={saisie.telephone} onChange={e => mettre({ telephone: e.target.value })} /></label>
      <label>{mots.recu}<input type="date" max={aujourdhui()} value={saisie.recueLe} onChange={e => mettre({ recueLe: e.target.value })} /></label>
      <label>Surface (m²)<input inputMode="decimal" value={saisie.surfaceM2} placeholder="Si connue" onChange={e => mettre({ surfaceM2: e.target.value })} /></label>
      <label>Façade{hub ? '' : ' sur la route'} (m)<input inputMode="decimal" value={saisie.facadeM} placeholder="Si connue" onChange={e => mettre({ facadeM: e.target.value })} /></label>
      <label>Profondeur (m)<input inputMode="decimal" value={saisie.profondeurM} placeholder="Si connue" onChange={e => mettre({ profondeurM: e.target.value })} /></label>
    </div>
    <label>{prevu}<select value={saisie.activite} onChange={e => mettre({ activite: e.target.value as Dossier['activite'] })}>{Object.entries(activites).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    {hub && <><p>Services prévus (facultatif)</p><div className={styles.couches}>{ORDRE_SERVICES.map(s => <label key={s}><input type="checkbox" checked={saisie.services.includes(s)} onChange={e => mettre({ services: e.target.checked ? [...saisie.services, s] : saisie.services.filter(x => x !== s) })} />{SERVICES[s]}</label>)}</div></>}
    <label>Situation du {hub ? 'lieu' : 'terrain'}<select value={saisie.titre} onChange={e => mettre({ titre: e.target.value as Dossier['titre'] })}>{Object.entries(TITRES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Origine<select value={saisie.origine} onChange={e => mettre({ origine: e.target.value as Dossier['origine'] })}>{Object.entries(ORIGINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Notes (facultatif)<textarea maxLength={1000} value={saisie.note} onChange={e => mettre({ note: e.target.value })} /></label>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" variant="outline" onClick={onFermer} disabled={occupe}>Annuler</Button><Button type="submit" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
