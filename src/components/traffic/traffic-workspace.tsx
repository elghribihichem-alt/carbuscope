'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowUpRight, Crosshair, FileDown, FlaskConical, Maximize, Minimize, Pencil, Plus, Route, Trash2, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import { ModuleHeader } from '@/components/shell/module-page'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { analyserTrafic, axesConnus, couleurTrafic, NATURES, nombre, RAYON_COMPTAGE_KM, traficDeStation, TRANCHES,
  type Comptage, type EspaceTrafic, type FiltresTrafic, type LigneComptage, type Point, type StationTrafic } from '@/lib/comptages-routiers'
import { distance } from '@/lib/stations-carte'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { ComptageEditor, saisieDepuis, saisieVide, type Saisie } from './comptage-editor'
import type { Choix, Couches } from './traffic-map'
import styles from '@/components/shell/carte-fiche.module.css'

const TrafficMap = dynamic(() => import('./traffic-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const COUCHES: [keyof Couches, string][] = [['comptages', 'Comptages'], ['hypotheses', 'Hypothèses'], ['stations', 'Stations']]

async function lireEspace(signal?: AbortSignal): Promise<EspaceTrafic> {
  const r = await fetch('/api/traffic', { cache: 'no-store', signal }), d = await r.json()
  if (!r.ok) throw new Error(d.error ?? 'Trafic routier indisponible.')
  return d
}

export function RoadTrafficWorkspace() {
  const [espace, setEspace] = useState<EspaceTrafic | null>(null), [erreur, setErreur] = useState(''), [essai, setEssai] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    lireEspace(c.signal).then(setEspace).catch(e => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [essai])
  if (espace) return <Trafic espace={espace} recharger={async () => setEspace(await lireEspace())} />
  return <div className="bb-module-page"><ModuleHeader title="Trafic routier" icon={Route} />
    {erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); setEssai(essai + 1) }}>Réessayer</Button></p>
      : <p role="status" className={styles.vide}>Chargement…</p>}</div>
}

function Trafic({ espace, recharger }: { espace: EspaceTrafic; recharger: () => Promise<void> }) {
  const { nom } = useLieux(), [confirmer, fenetre] = useConfirmation()
  const [filtres, setFiltres] = useState<FiltresTrafic>({ gouvernorat: '', axe: '', enseigne: '' })
  const [couches, setCouches] = useState<Couches>({ comptages: true, hypotheses: true, stations: true }), [fond, setFond] = useState<BasemapId>('blackbaril')
  const [choix, setChoix] = useState<Choix | null>(null), [focus, setFocus] = useState<Point | null>(null), [cadrage, setCadrage] = useState(0)
  const [saisie, setSaisie] = useState<Saisie | null>(null), [placement, setPlacement] = useState(false)
  const [message, setMessage] = useState(''), [erreur, setErreur] = useState(''), [export_, setExport] = useState(false)
  const zone = useRef<HTMLElement>(null), [plein, setPlein] = useState(false)
  useEffect(() => {
    const suivre = () => setPlein(!!zone.current && document.fullscreenElement === zone.current)
    document.addEventListener('fullscreenchange', suivre)
    return () => document.removeEventListener('fullscreenchange', suivre)
  }, [])
  const quitterPlein = async () => { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}) }
  const analyse = useMemo(() => analyserTrafic(espace, filtres), [espace, filtres]), axes = useMemo(() => axesConnus(espace), [espace])
  const enseignes = useMemo(() => [...new Map(espace.stations.map(s => [s.brandSlug ?? '', s.brandName])).entries()].filter(([slug]) => slug).sort((a, b) => a[1].localeCompare(b[1], 'fr')), [espace])
  const gouvernorats = useMemo(() => espace.gouvernorats.map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const ligne = choix?.genre === 'comptage' ? analyse.lignes.find(l => l.comptage.id === choix.id) : undefined
  const station = choix?.genre === 'station' ? espace.stations.find(s => s.id === choix.id) : undefined
  const mesures = analyse.lignes.filter(l => l.comptage.nature === 'COMPTAGE').length

  const filtrer = (patch: Partial<FiltresTrafic>) => { setFiltres(f => ({ ...f, ...patch })); setChoix(null); setFocus(null); setCadrage(c => c + 1) }
  const voir = (c: Choix, point: Point | null) => { if (saisie) return; setChoix(c); setFocus(point ? [...point] : null) }
  const fermer = () => { setSaisie(null); setPlacement(false) }
  const saisir = (s: Saisie) => { setMessage(''); setErreur(''); setSaisie(s); setPlacement(!s.point); if (s.point) setFocus([...s.point]) }
  async function supprimer(c: Comptage) {
    await quitterPlein() // la fenêtre de confirmation s'ouvre hors de la carte
    if (!(await confirmer({ titre: `Supprimer « ${c.axe} · ${c.lieu} » ?`, texte: 'La fiche disparaît de votre espace. L’historique garde sa trace.', action: 'Supprimer', danger: true }))) return
    setMessage(''); setErreur('')
    try {
      const r = await fetch('/api/traffic?' + new URLSearchParams({ id: c.id, version: String(c.version) }), { method: 'DELETE' })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Suppression indisponible.')
      setChoix(null); await recharger(); setMessage('Fiche supprimée.')
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Suppression indisponible.') }
  }
  async function telecharger() {
    setErreur(''); setExport(true)
    try {
      const r = await fetch('/api/traffic?' + new URLSearchParams({ ...filtres, export: 'pdf' }), { cache: 'no-store' })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'PDF indisponible.')
      const url = URL.createObjectURL(await r.blob()), a = document.createElement('a')
      a.href = url; a.download = 'black-baril-trafic-routier.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setErreur(e instanceof Error ? e.message : 'PDF indisponible.') } finally { setExport(false) }
  }

  return <div className={`bb-module-page ${styles.page}`}>
    <ModuleHeader title="Trafic routier" icon={Route} description="Combien de véhicules passent près des stations, axe par axe."
      actions={<>{espace.saisie.creer && <Button size="sm" onClick={() => saisir(saisieVide({ axe: filtres.axe }))} disabled={!!saisie}><Plus aria-hidden />Ajouter un comptage</Button>}
        {espace.exporter && <Button variant="outline" size="sm" disabled={export_} onClick={() => void telecharger()}><FileDown aria-hidden />{export_ ? 'Préparation…' : 'Exporter le PDF'}</Button>}</>} />
    {message && <p role="status" className={styles.message}>{message}</p>}
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <div className={styles.filtres}>
      <label>Gouvernorat<select value={filtres.gouvernorat} onChange={e => filtrer({ gouvernorat: e.target.value })}><option value="">{espace.gouvernorats.length === 24 ? 'Toute la Tunisie' : 'Tout mon périmètre'}</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Axe<select value={filtres.axe} onChange={e => filtrer({ axe: e.target.value })}><option value="">Tous les axes</option>{axes.map(a => <option key={a}>{a}</option>)}</select></label>
      <label>Stations affichées<select value={filtres.enseigne} onChange={e => filtrer({ enseigne: e.target.value })}><option value="">Toutes les enseignes</option>{enseignes.map(([slug, n]) => <option key={slug} value={slug}>{n}</option>)}</select></label>
    </div>
    <section ref={zone} className={styles.zone} aria-label="Carte du trafic routier">
      <div className={styles.barre}>
        <div className={styles.couches}>{COUCHES.map(([cle, titre]) => <label key={cle}><input type="checkbox" checked={couches[cle]} onChange={e => setCouches({ ...couches, [cle]: e.target.checked })} />{titre}</label>)}</div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          <Button size="sm" variant="outline" onClick={() => { setFocus(null); setCadrage(cadrage + 1) }}><Crosshair aria-hidden />Cadrer</Button>
          <Button size="sm" variant="outline" onClick={() => void (plein ? quitterPlein() : zone.current?.requestFullscreen?.().catch(() => setErreur('Plein écran indisponible ici.')))}>{plein ? <Minimize aria-hidden /> : <Maximize aria-hidden />}{plein ? 'Quitter le plein écran' : 'Plein écran'}</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={placement || undefined}>
          <TrafficMap fond={fond} analyse={analyse} couches={couches} cible={Boolean(filtres.gouvernorat || filtres.axe)} choix={choix} onChoix={c => { if (!saisie) setChoix(c) }} cadrage={cadrage} focus={focus}
            placement={placement} onPlacer={point => { if (saisie) { setSaisie({ ...saisie, point }); setPlacement(false) } }} brouillon={saisie?.point ?? null} />
          {placement && <p className={styles.consigne} role="status">Cliquez sur la route, à l’endroit du comptage.</p>}
          <div className={styles.legende} aria-label="Légende"><strong>Véhicules par jour, tous types</strong>{TRANCHES.map(t => <span key={t.libelle}><i style={{ background: t.couleur }} />{t.libelle}</span>)}<span><i className={styles.pointille} />Hypothèse</span></div>
        </div>
        <aside className={styles.cote} aria-label="Fiche">
          {saisie ? <ComptageEditor saisie={saisie} axes={axes} enseigne={espace.enseigne} placement={placement} onChange={setSaisie} onPlacer={() => setPlacement(!placement)} onFermer={fermer}
            onEnregistre={async () => { fermer(); setMessage('Fiche enregistrée, visible par votre enseigne seulement.'); await recharger().catch(() => setMessage('Fiche enregistrée. Rechargez la page pour la voir.')) }} />
            : ligne ? <FicheComptage ligne={ligne} enseigne={espace.enseigne} gouvernorat={nom(ligne.comptage.gouvernorat)} fermer={() => setChoix(null)}
              modifier={!ligne.comptage.partage && espace.saisie.modifier ? () => saisir(saisieDepuis(ligne.comptage)) : undefined} supprimer={!ligne.comptage.partage && espace.saisie.supprimer ? () => void supprimer(ligne.comptage) : undefined}
              voirStation={s => voir({ genre: 'station', id: s.id }, s.point)} />
              : station ? <FicheStation station={station} espace={espace} gouvernorat={nom(station.gouvernorat)} fermer={() => setChoix(null)}
                simuler={espace.saisie.creer && station.point && !station.aRelever ? () => saisir(saisieVide({ nature: 'HYPOTHESE', axe: station.axes[0] ?? '', lieu: `Devant ${station.name}`, point: station.point })) : undefined} />
                : <>
                  <header className={styles.fiche}><div><p>Dans cette sélection</p><h2>{filtres.gouvernorat ? nom(filtres.gouvernorat) : filtres.axe || 'Vue d’ensemble'}</h2></div></header>
                  <dl className={styles.chiffres}><Chiffre titre="Comptages" valeur={mesures} /><Chiffre titre="Hypothèses" valeur={analyse.lignes.length - mesures} />
                    <Chiffre titre="Stations" valeur={analyse.stations.length} /><Chiffre titre="Dont axe connu" valeur={analyse.stations.filter(s => s.axes.length).length} /></dl>
                  <div className={styles.corps}><p>Choisissez un comptage ou une station sur la carte.</p>
                    <p className={styles.aide}>Les comptages officiels sont ajoutés par BLACK BARIL dès leur réception.{espace.saisie.creer ? ' Vous pouvez ajouter les vôtres, ou une hypothèse pour simuler : ils ne sont visibles que par votre enseigne.' : ''}</p>
                    {!espace.stationsDisponibles && <p className={styles.aide}>Le droit de consulter Mes stations est nécessaire pour afficher les stations.</p>}</div>
                </>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="trafic-liste"><h2 id="trafic-liste" className={styles.titre}>Comptages et hypothèses</h2>
      {analyse.lignes.length ? <div className={styles.tableau}><table><thead><tr>{['Axe et lieu', 'Gouvernorat', 'Véhicules / jour', 'Poids lourds', 'Année', 'Origine', `Stations à moins de ${RAYON_COMPTAGE_KM} km`, 'Véhicules par station'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{analyse.lignes.map(({ comptage: c, miennes, autres, parStation }) => <tr key={c.id} data-actif={choix?.id === c.id || undefined}>
          <td><button type="button" className={styles.lien} onClick={() => voir({ genre: 'comptage', id: c.id }, c.point)}>{c.axe} · {c.lieu}</button></td><td>{nom(c.gouvernorat)}</td>
          <td className={styles.nombre}><i style={{ background: couleurTrafic(c.vehicules) }} />{nombre(c.vehicules)}</td><td>{c.poidsLourds === null ? '—' : `${nombre(c.poidsLourds, 1)} %`}</td><td>{c.annee}</td>
          <td><span className={c.nature === 'HYPOTHESE' ? styles.hypothese : styles.mesure}>{NATURES[c.nature]}</span> {c.partage ? 'BLACK BARIL' : espace.enseigne}</td>
          <td>{miennes} {espace.enseigne} · {autres} autre{autres > 1 ? 's' : ''}</td><td>{parStation === null ? '—' : nombre(parStation)}</td></tr>)}</tbody></table></div>
        : <p className={styles.vide}>Aucun comptage dans cette sélection.</p>}
    </section>
    {fenetre}
  </div>
}

const Chiffre = ({ titre, valeur }: { titre: string; valeur: string | number }) => <div><dt>{titre}</dt><dd>{typeof valeur === 'number' ? nombre(valeur) : valeur}</dd></div>
const Tete = ({ sur, titre, fermer }: { sur: string; titre: string; fermer: () => void }) => <header className={styles.fiche}><div><p>{sur}</p><h2>{titre}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>

function FicheComptage({ ligne: { comptage: c, stations, parStation }, enseigne, gouvernorat, fermer, modifier, supprimer, voirStation }: {
  ligne: LigneComptage; enseigne: string; gouvernorat: string; fermer: () => void; modifier?: () => void; supprimer?: () => void; voirStation: (s: StationTrafic) => void
}) {
  return <><Tete sur={`${NATURES[c.nature]} · ${c.partage ? 'BLACK BARIL' : enseigne}`} titre={`${c.axe} · ${c.lieu}`} fermer={fermer} />
    <dl className={styles.chiffres}><Chiffre titre="Véhicules / jour" valeur={c.vehicules} /><Chiffre titre="Poids lourds" valeur={c.poidsLourds === null ? '—' : `${nombre(c.poidsLourds, 1)} %`} />
      <Chiffre titre="Année" valeur={String(c.annee)} /><Chiffre titre="Véhicules par station" valeur={parStation ?? '—'} /></dl>
    <div className={styles.corps}>
      {c.nature === 'HYPOTHESE' && <p className={styles.alerte}>Hypothèse de votre enseigne : ce n’est pas une mesure.</p>}
      <p>{gouvernorat}{c.source && ` · ${c.source}`}</p>{c.note && <p className={styles.aide}>{c.note}</p>}
      {c.url && <a href={c.url} target="_blank" rel="noreferrer">Consulter la source <ArrowUpRight size={13} aria-hidden /></a>}
      <h3>Stations reliées</h3>
      {stations.length ? <ul className={styles.liste}>{stations.map(({ station: s, km }) => <li key={s.id}><button type="button" onClick={() => voirStation(s)}><i style={{ background: s.brandColor }} /><span>{s.name}<small>{s.brandName}</small></span><b>{distance(km)}</b></button></li>)}</ul>
        : <p className={styles.aide}>Aucune station en service sur {c.axe} à moins de {RAYON_COMPTAGE_KM} km.</p>}
      {(modifier || supprimer) && <div className={styles.actions}>{modifier && <Button size="sm" variant="outline" onClick={modifier}><Pencil aria-hidden />Modifier</Button>}{supprimer && <Button size="sm" variant="outline" onClick={supprimer}><Trash2 aria-hidden />Supprimer</Button>}</div>}
    </div></>
}

function FicheStation({ station: s, espace, gouvernorat, fermer, simuler }: { station: StationTrafic; espace: EspaceTrafic; gouvernorat: string; fermer: () => void; simuler?: () => void }) {
  const trafic = traficDeStation(espace, s)
  return <><Tete sur={`${s.brandName} · ${gouvernorat}`} titre={s.name} fermer={fermer} />
    <div className={styles.corps}><h3>Trafic par axe</h3>
      {s.aRelever ? <p className={styles.aide}>Position à relever : aucun comptage ne peut lui être relié.</p>
        : !trafic.length ? <p className={styles.aide}>Axe à renseigner dans la fiche de la station.</p>
          : trafic.map(({ axe, valeurs }) => <div key={axe} className={styles.axe}><b>{axe}</b>{valeurs.length ? valeurs.map(({ comptage: c, km }) => <p key={c.id}>{nombre(c.vehicules)} véh./jour · {NATURES[c.nature]} {c.annee}, à {distance(km)}</p>)
            : <p className={styles.aide}>Aucun comptage à moins de {RAYON_COMPTAGE_KM} km.</p>}</div>)}
      {simuler && <Button size="sm" variant="outline" onClick={simuler}><FlaskConical aria-hidden />Simuler un trafic ici</Button>}
    </div></>
}
