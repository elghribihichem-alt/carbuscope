'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Crosshair, Plus } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { ETATS, etatDe, type Demande, type Dossier, type EspaceDemandes, type Etat } from '@/lib/demandes-terrain'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import type { Point } from '@/lib/stations-carte'
import { DemandeEditor, saisieDepuis, saisieVide, type Saisie } from './demande-editor'
import { DemandeDossier } from './demande-dossier'
import { COULEUR_ETAT, envoyer, jourDit } from './outils'

const DemandesMap = dynamic(() => import('./demandes-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const ORDRE = Object.keys(ETATS) as Etat[]
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Terrain étudié dans l'onglet voisin, à transformer en demande. */
export type Depart = { point: Point; lieu?: string }

async function lireEspace(signal?: AbortSignal): Promise<EspaceDemandes> {
  const r = await fetch('/api/radar/demandes', { cache: 'no-store', signal }), d = await r.json()
  if (!r.ok) throw new Error(d.error ?? 'Demandes indisponibles.')
  return d
}
export function DemandesWorkspace({ depart, onDepartLu }: { depart: Depart | null; onDepartLu: () => void }) {
  const [espace, setEspace] = useState<EspaceDemandes | null>(null), [erreur, setErreur] = useState(''), [essai, setEssai] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    lireEspace(c.signal).then(setEspace).catch(e => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [essai])
  if (espace) return <Demandes espace={espace} recharger={async () => setEspace(await lireEspace())} depart={depart} onDepartLu={onDepartLu} />
  return erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); setEssai(essai + 1) }}>Réessayer</Button></p> : <p role="status" className={styles.vide}>Chargement…</p>
}

function Demandes({ espace, recharger, depart, onDepartLu }: { espace: EspaceDemandes; recharger: () => Promise<void>; depart: Depart | null; onDepartLu: () => void }) {
  const { nom } = useLieux()
  const [etat, setEtat] = useState<Etat | ''>(''), [gouvernorat, setGouvernorat] = useState(''), [recherche, setRecherche] = useState(''), [fond, setFond] = useState<BasemapId>('blackbaril'), [cadrage, setCadrage] = useState(0)
  const [ouverte, setOuverte] = useState<string | null>(null), [message, setMessage] = useState('')
  const [saisie, setSaisie] = useState<Saisie | null>(() => depart && espace.droits.creer ? saisieVide({ point: depart.point, lieu: depart.lieu ?? '' }) : null), [placement, setPlacement] = useState(false)
  // Le terrain transmis ne sert qu'une fois : revenir sur l'onglet ne rouvre pas la saisie.
  useEffect(() => { if (depart) onDepartLu() }, [depart, onDepartLu])
  const gouvernorats = useMemo(() => [...new Set(espace.demandes.map(d => d.gouvernorat))].map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const horsEtat = useMemo(() => espace.demandes.filter(d => (!gouvernorat || d.gouvernorat === gouvernorat) && (!recherche.trim() || cle(`${d.numero} ${d.lieu} ${d.demandeur} ${d.telephone} ${nom(d.delegation)}`).includes(cle(recherche.trim())))), [espace, gouvernorat, recherche, nom])
  const demandes = etat ? horsEtat.filter(d => etatDe(d) === etat) : horsEtat, compte = (e: Etat) => horsEtat.filter(d => etatDe(d) === e).length
  const demande = espace.demandes.find(d => d.numero === ouverte)
  const saisir = (s: Saisie) => { setMessage(''); setOuverte(null); setSaisie(s); setPlacement(!s.point) }
  const fermer = () => { setSaisie(null); setPlacement(false) }
  async function enregistrer(data: Dossier) {
    const s = saisie!, { numero = s.numero } = s.numero ? await envoyer('PATCH', { numero: s.numero, version: s.version, operation: { action: 'DOSSIER', data } }) : await envoyer('POST', data)
    fermer(); await recharger().catch(() => {}); setOuverte(numero ?? null)
  }

  if (demande) return <DemandeDossier key={demande.numero} demande={demande} espace={espace} recharger={recharger} ouvrir={setOuverte} fermer={() => setOuverte(null)} modifier={() => saisir(saisieDepuis(demande))}
    supprimee={async () => { setOuverte(null); await recharger(); setMessage(`Demande ${demande.numero} supprimée.`) }} />

  return <div className={styles.page}>
    {message && <p role="status" className={styles.message}>{message}</p>}
    <div className={styles.filtres}>
      <label>État<select value={etat} onChange={e => { setEtat(e.target.value as Etat | ''); setCadrage(cadrage + 1) }}><option value="">Toutes ({horsEtat.length})</option>{ORDRE.map(e => <option key={e} value={e}>{ETATS[e]} ({compte(e)})</option>)}</select></label>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => { setGouvernorat(e.target.value); setCadrage(cadrage + 1) }}><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Rechercher<input type="search" value={recherche} placeholder="Nom, lieu, téléphone, numéro" onChange={e => setRecherche(e.target.value)} /></label>
    </div>
    <section className={styles.zone} aria-label="Carte des demandes de terrain">
      <div className={styles.barre}>
        <div className={styles.couches}>{espace.droits.creer && <Button size="sm" disabled={!!saisie} onClick={() => saisir(saisieVide())}><Plus aria-hidden />Nouvelle demande</Button>}</div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          <Button size="sm" variant="outline" onClick={() => setCadrage(cadrage + 1)}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={placement || undefined}>
          <DemandesMap fond={fond} demandes={demandes} cible={demandes.length > 0} cadrage={cadrage} brouillon={saisie?.point ?? null} placement={placement} onDemande={n => { if (!saisie) setOuverte(n) }} onPlacer={point => { if (saisie) { setSaisie({ ...saisie, point }); setPlacement(false) } }} />
          {placement && <p className={styles.consigne} role="status">Cliquez à l’endroit du terrain, ou collez sa position.</p>}
          <div className={styles.legende} aria-label="Légende"><strong>Terrains proposés</strong>{ORDRE.map(e => <span key={e}><i style={{ background: COULEUR_ETAT[e], borderRadius: 2, transform: 'rotate(45deg) scale(.8)' }} />{ETATS[e]}</span>)}</div>
        </div>
        <aside className={styles.cote} aria-label={saisie ? 'Saisie' : 'Résumé'}>
          {saisie ? <DemandeEditor saisie={saisie} enseigne={espace.enseigne} placement={placement} onChange={setSaisie} onPlacer={() => setPlacement(!placement)} onFermer={fermer} onEnregistrer={enregistrer} />
            : <><header className={styles.fiche}><div><p>Demandes de terrain</p><h2>{gouvernorat ? nom(gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
              <dl className={styles.chiffres}>{ORDRE.slice(0, 4).map(e => <div key={e}><dt>{ETATS[e]}</dt><dd>{compte(e)}</dd></div>)}</dl>
              <div className={styles.corps}><p>{espace.demandes.length ? 'Ouvrez une demande sur la carte ou dans la liste.' : 'Aucune demande pour le moment.'}</p>
                <p className={styles.aide}>Un propriétaire propose son terrain : ouvrez sa demande pendant le rendez-vous, avec la position du terrain. Les mesures, les avis, la visite et la décision restent dans le même dossier, visible par votre enseigne seulement.</p></div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="demandes-liste"><h2 id="demandes-liste" className={styles.titre}>Liste des demandes</h2>
      {demandes.length ? <div className={styles.tableau}><table><thead><tr>{['Numéro', 'Emplacement', 'Délégation', 'Demandeur', 'Reçue le', 'Avis', 'État'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{demandes.map(d => <Ligne key={d.numero} d={d} nom={nom} ouvrir={() => { fermer(); setMessage(''); setOuverte(d.numero) }} />)}</tbody></table></div>
        : <p className={styles.vide}>{espace.demandes.length ? 'Aucune demande dans cette sélection.' : 'La première demande apparaîtra ici.'}</p>}
    </section>
  </div>
}

const Ligne = ({ d, nom, ouvrir }: { d: Demande; nom: (code: string) => string; ouvrir: () => void }) => <tr>
  <td><button type="button" className={styles.lien} onClick={ouvrir}>{d.numero}</button></td><td>{d.lieu}</td><td>{nom(d.delegation)}, {nom(d.gouvernorat)}</td><td>{d.demandeur}</td><td>{jourDit(d.recueLe)}</td><td>{d.avis.length || '—'}</td>
  <td className={styles.nombre}><i style={{ background: COULEUR_ETAT[etatDe(d)] }} />{ETATS[etatDe(d)]}</td></tr>
