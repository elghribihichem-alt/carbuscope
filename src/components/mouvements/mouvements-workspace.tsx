'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Activity, Crosshair, Download, ExternalLink, Pencil, Plus, Send, Trash2, Undo2, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { telechargerCsv } from '@/lib/csv'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { direAvant, filtrer, mouvementsCsv, ORDRE, PERIODES, PROPOSITIONS, SOURCES, TYPES, type EspaceMouvements, type Filtres, type Mouvement, type TypeMouvement } from '@/lib/mouvements'
import type { Point, StationCarte } from '@/lib/stations-carte'
import { envoyer } from './envoyer'
import { NoterMouvement, type Depart } from './noter-mouvement'

const MouvementsMap = dynamic(() => import('./mouvements-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const jourDit = (iso: string) => iso.split('-').reverse().join('/')
const Signe = ({ type, taille = 17 }: { type: TypeMouvement; taille?: number }) => <svg viewBox="0 0 24 24" width={taille} height={taille} aria-hidden style={{ flex: 'none' }}><circle cx="12" cy="12" r="11" fill={TYPES[type].couleur} /><path d={TYPES[type].signe} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>

export function MouvementsWorkspace() {
  const [espace, setEspace] = useState<EspaceMouvements | null>(null), [erreur, setErreur] = useState('')
  const lire = useCallback(async (signal?: AbortSignal) => {
    const r = await fetch('/api/mouvements', { cache: 'no-store', signal }), d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Mouvements indisponibles.')
    setEspace(d); setErreur('')
  }, [])
  useEffect(() => { const c = new AbortController(); lire(c.signal).catch(e => { if (!c.signal.aborted) setErreur(e.message) }); return () => c.abort() }, [lire])
  return <div className="bb-module-page">
    <ModuleHeader title="Mouvements du marché" icon={Activity} description="Qui ouvre, ferme, rénove ou change d’enseigne, avec la date et la source." />
    <div className="pt-4">{erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); lire().catch(e => setErreur(e.message)) }}>Réessayer</Button></p>
      : espace ? <Mouvements espace={espace} recharger={() => lire()} /> : <p role="status" className={styles.vide}>Chargement…</p>}</div>
  </div>
}

function Mouvements({ espace, recharger }: { espace: EspaceMouvements; recharger: () => Promise<void> }) {
  const { nom } = useLieux(), { droits } = espace
  const [filtres, setFiltres] = useState<Filtres>({ gouvernorat: '', type: '', enseigne: '', jours: 365 }), [fond, setFond] = useState<BasemapId>('blackbaril'), [voirStations, setVoirStations] = useState(true), [cadrage, setCadrage] = useState(0)
  const [ouvert, setOuvert] = useState<string | null>(null), [message, setMessage] = useState('')
  const [saisie, setSaisie] = useState<{ depart: Depart | null; mode: 'STATION' | 'POINT' } | null>(null), [station, setStation] = useState<StationCarte | null>(null), [point, setPoint] = useState<Point | null>(null)
  const liste = useMemo(() => filtrer(espace.mouvements, filtres), [espace, filtres]), compte = (t: TypeMouvement) => liste.filter(m => m.type === t).length, choisi = espace.mouvements.find(m => m.id === ouvert)
  const gouvernorats = useMemo(() => [...new Set(espace.mouvements.map(m => m.gouvernorat))].map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const enseignes = useMemo(() => [...new Map(espace.mouvements.flatMap(m => m.enseigne ? [[m.enseigne, m.enseigneNom] as const] : []))].sort((a, b) => a[1].localeCompare(b[1], 'fr')), [espace])
  const filtrerPar = (patch: Partial<Filtres>) => { setFiltres({ ...filtres, ...patch }); setOuvert(null); setCadrage(cadrage + 1) }
  const noter = (depart: Depart | null) => { setMessage(''); setOuvert(null); setStation(null); setPoint(depart?.point ?? null); setSaisie({ depart, mode: depart || !droits.noterStation ? 'POINT' : 'STATION' }) }
  const fermer = () => { setSaisie(null); setStation(null); setPoint(null) }
  const lieu = (m: Mouvement) => [m.delegation ? nom(m.delegation) : '', nom(m.gouvernorat)].filter(Boolean).join(', ')

  return <div className={styles.page}>
    {message && <p role="status" className={styles.message}>{message}</p>}
    {espace.empechement === 'STATIONS' && <p className={styles.message}>Le droit de consulter Mes stations est nécessaire pour voir les mouvements des stations recensées.</p>}
    <div className={styles.filtres} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
      <label>Gouvernorat<select value={filtres.gouvernorat} onChange={e => filtrerPar({ gouvernorat: e.target.value })}><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Mouvement<select value={filtres.type} onChange={e => filtrerPar({ type: e.target.value as Filtres['type'] })}><option value="">Tous les mouvements</option>{ORDRE.map(t => <option key={t} value={t}>{TYPES[t].libelle}</option>)}</select></label>
      <label>Enseigne<select value={filtres.enseigne} onChange={e => filtrerPar({ enseigne: e.target.value })}><option value="">Toutes les enseignes</option>{enseignes.map(([slug, n]) => <option key={slug} value={slug}>{n}</option>)}</select></label>
      <label>Constaté<select value={filtres.jours} onChange={e => filtrerPar({ jours: Number(e.target.value) })}>{[30, 90, 365, 0].map(j => <option key={j} value={j}>{PERIODES[j as keyof typeof PERIODES]}</option>)}</select></label>
    </div>
    <section className={styles.zone} aria-label="Carte des mouvements">
      <div className={styles.barre}>
        <div className={styles.couches}>{(droits.noterStation || droits.noterNouvelle) && <Button size="sm" disabled={!!saisie} onClick={() => noter(null)}><Plus aria-hidden />Noter un mouvement</Button>}
          <label><input type="checkbox" checked={voirStations} onChange={e => setVoirStations(e.target.checked)} />Stations</label></div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          {droits.exporter && <Button size="sm" variant="outline" disabled={!liste.length} onClick={() => telechargerCsv(mouvementsCsv(liste, c => nom(c) || c), 'black-baril-mouvements.csv')}><Download aria-hidden />Exporter (CSV)</Button>}
          <Button size="sm" variant="outline" onClick={() => { setOuvert(null); setCadrage(cadrage + 1) }}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={saisie?.mode === 'POINT' || undefined}>
          <MouvementsMap fond={fond} mouvements={liste} stations={voirStations || saisie?.mode === 'STATION' ? espace.stations : []} ouvert={ouvert} choisie={station?.id ?? null} cible={liste.length > 0} cadrage={cadrage} brouillon={point} mode={saisie?.mode ?? 'LIRE'} onMouvement={id => { setMessage(''); setOuvert(id) }} onStation={setStation} onPlacer={setPoint} />
          {saisie && !station && !point && <p className={styles.consigne}>{saisie.mode === 'STATION' ? 'Cliquez sur la station concernée.' : 'Cliquez à l’endroit exact.'}</p>}
          <div className={styles.legende} aria-label="Légende"><strong>Mouvements</strong>{ORDRE.map(t => <span key={t}><Signe type={t} taille={14} />{TYPES[t].libelle}</span>)}</div>
        </div>
        <aside className={styles.cote} aria-label={saisie ? 'Saisie' : 'Fiche'}>
          {saisie ? <NoterMouvement key={saisie.depart?.id ?? 'nouveau'} depart={saisie.depart} enseigne={espace.enseigne} stations={espace.stations} station={station} point={point} droits={droits} nom={nom} onType={mode => { setSaisie({ ...saisie, mode }); setStation(null); setPoint(null) }} onStation={setStation} onPoint={setPoint} onFermer={fermer}
              onFait={async dit => { await recharger(); fermer(); setCadrage(c => c + 1); setMessage(dit) }} />
            : choisi ? <Fiche key={`${choisi.id}:${choisi.version}`} mouvement={choisi} lieu={lieu(choisi)} droits={droits} fermer={() => setOuvert(null)} modifier={() => noter({ id: choisi.id, version: choisi.version, type: choisi.type as Depart['type'], enseigne: choisi.enseigne as Depart['enseigne'], repere: choisi.nom, note: choisi.note, le: choisi.le, source: choisi.source, point: choisi.point as Depart['point'] })}
                fait={async (dit, garder) => { await recharger(); if (!garder) setOuvert(null); setMessage(dit) }} />
              : <><header className={styles.fiche}><div><p>{PERIODES[filtres.jours as keyof typeof PERIODES]}</p><h2>{filtres.gouvernorat ? nom(filtres.gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
                <dl className={styles.chiffres}>{ORDRE.map(t => <div key={t}><dt>{TYPES[t].libelle}</dt><dd>{compte(t)}</dd></div>)}</dl>
                <div className={styles.corps}><p>{liste.length ? 'Choisissez un mouvement sur la carte ou dans la liste.' : 'Aucun mouvement dans cette sélection.'}</p>
                  <p className={styles.aide}>Une station dont l’état était inconnu et qui est vue ouverte n’est pas un mouvement : c’est un contrôle.</p></div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="mouvements-liste"><h2 id="mouvements-liste" className={styles.titre}>Liste des mouvements, du plus récent au plus ancien</h2>
      {liste.length ? <div className={styles.tableau}><table><thead><tr>{['Constaté le', 'Mouvement', 'Station', 'Enseigne', 'Lieu', 'Avant', 'Source', 'Origine'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{liste.map(m => <tr key={m.id} data-actif={ouvert === m.id || undefined}><td className={styles.nombre}>{jourDit(m.le)}</td><td><span className={styles.placer} style={{ flexWrap: 'nowrap', gap: 7 }}><Signe type={m.type} />{TYPES[m.type].libelle}</span></td>
          <td><button type="button" className={styles.lien} onClick={() => { setMessage(''); if (!saisie) setOuvert(m.id) }}>{m.nom}</button></td><td>{m.enseigneNom}</td><td>{lieu(m)}</td><td>{direAvant(m) || '—'}</td><td>{SOURCES[m.source]}</td><td>{m.origine === 'COMMUN' ? 'Référentiel BLACK BARIL' : 'Votre enseigne seulement'}</td></tr>)}</tbody></table></div>
        : <p className={styles.vide}>Aucun mouvement dans cette sélection.</p>}
      <p className={styles.aide}>La date est celle du constat, pas toujours celle du changement. Le recensement n’est pas complet : l’absence de mouvement ne prouve pas que rien n’a changé.</p>
    </section>
  </div>
}

function Fiche({ mouvement: m, lieu, droits, fermer, modifier, fait }: { mouvement: Mouvement; lieu: string; droits: EspaceMouvements['droits']; fermer: () => void; modifier: () => void; fait: (dit: string, garder?: boolean) => Promise<void> }) {
  const [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false), [confirmer, fenetre] = useConfirmation(), prive = m.origine === 'PRIVE', avant = direAvant(m)
  async function agir(question: Parameters<typeof confirmer>[0], action: () => Promise<unknown>, dit: string, garder?: boolean) {
    if (!(await confirmer(question))) return
    setOccupe(true); setErreur('')
    try { await action(); await fait(dit, garder) } catch (e) { setErreur(e instanceof Error ? e.message : 'Action impossible.'); setOccupe(false) }
  }
  const proposer = () => agir({ titre: 'Proposer ce mouvement à BLACK BARIL ?', texte: `S’il est retenu, ${m.station ? 'l’état de la station change' : 'la station entre'} dans le référentiel commun, pour toutes les enseignes. Votre note et votre nom restent chez vous.`, action: 'Proposer' },
    () => envoyer('/api/mouvements', 'PATCH', { action: 'PROPOSER', id: m.id, version: m.version }), 'Mouvement proposé à BLACK BARIL.', true)
  // Le journal ne s'efface pas : l'état d'avant, à la même date, annule l'erreur et la sort de la liste.
  const annuler = () => agir({ titre: `Annuler « ${TYPES[m.type].libelle} » ?`, texte: 'À utiliser pour une erreur de saisie. La station retrouve son état d’avant dans votre espace, et le mouvement sort de la liste. Le journal de la station garde la trace des deux.', action: 'Annuler ce mouvement', danger: true },
    () => envoyer(`/api/stations/${encodeURIComponent(m.station!.id)}/evenements`, 'POST', { status: m.avant === 'CLOSED' || m.avant === 'RENOVATION' ? m.avant : 'ACTIVE', occurredOn: m.le, source: 'AUTRE', note: 'Erreur de saisie corrigée' }), 'Mouvement annulé.')
  const supprimer = () => agir({ titre: `Supprimer « ${m.nom} » ?`, texte: 'La station notée est effacée de votre espace. L’historique garde la trace de la suppression.', action: 'Supprimer', danger: true },
    () => envoyer(`/api/mouvements?id=${encodeURIComponent(m.id)}&version=${m.version}`, 'DELETE'), 'Mouvement supprimé.')
  return <><header className={styles.fiche}><div><p className={styles.placer} style={{ gap: 6 }}><Signe type={m.type} />{TYPES[m.type].libelle}</p><h2>{m.nom}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>
    <div className={styles.corps}>
      <p>{m.enseigneNom}{m.station ? ` · ${m.station.code}` : ''}<br />{lieu}</p>
      {m.point && <p><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${m.point[1]},${m.point[0]}`}>Y aller<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> <small>{m.point[1].toFixed(6)}, {m.point[0].toFixed(6)}</small></p>}
      <p>Constaté le <strong>{jourDit(m.le)}</strong>{avant && <><br />Avant : {avant}</>}<br />Source : {SOURCES[m.source]}</p>
      {m.note && <p>{m.note}</p>}
      <p className={styles.aide}>{prive ? `Visible chez vous seulement · noté par ${m.auteur}` : 'Référentiel BLACK BARIL, visible de toutes les enseignes'}{m.proposition && <><br />{PROPOSITIONS[m.proposition]}</>}</p>
      {!m.station && <p className={styles.alerte}>Pas encore dans le référentiel : elle n’entre dans aucun calcul.</p>}
      {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
      {prive && <div className={styles.placer}>
        {droits.modifier && m.proposition !== 'PROPOSE' && m.proposition !== 'RETENU' && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void proposer()}><Send aria-hidden />Proposer à BLACK BARIL</Button>}
        {m.station ? droits.noterStation && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void annuler()}><Undo2 aria-hidden />Annuler, c’est une erreur</Button>
          : <>{droits.modifier && <Button size="sm" variant="outline" disabled={occupe} onClick={modifier}><Pencil aria-hidden />Modifier</Button>}{droits.supprimer && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void supprimer()}><Trash2 aria-hidden />Supprimer</Button>}</>}
      </div>}
    </div>{fenetre}</>
}
