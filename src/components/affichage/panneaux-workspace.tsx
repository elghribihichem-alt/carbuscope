'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ChevronRight, Crosshair, FileText, Megaphone, Plus, Sheet } from 'lucide-react'
import { toast } from 'sonner'
import tables from '@/components/competition/competition.module.css'
import { BrandLogo } from '@/components/shell/brand-logo'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { affichesActuelles, direConstat, ECLAIRAGES, formatDe, manquesDe, ORIENTATIONS, RAYONS, stationsAutour, voisinage, VOISINAGES, vuCorrespond, type EspaceAffichage, type Panneau, type Voisinage, type VuFiltre } from '@/lib/affichage'
import { feuillePanneaux, pdfPanneaux, telechargerClasseur } from '@/lib/affichage-exports'
import { casseNomStation } from '@/lib/libelles-station'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { distance, nombre, type Point } from '@/lib/stations-carte'
import { useAppStore } from '@/store/app-store'
import { FichePanneau } from './fiche-panneau'
import { SaisiePanneau } from './saisie-panneau'

const PanneauxMap = dynamic(() => import('./panneaux-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const jourDit = (iso: string) => iso.split('-').reverse().join('/')
const Planche = ({ fond, pointille }: { fond: string; pointille?: boolean }) => <svg viewBox="0 0 20 14" width="18" height="13" aria-hidden><rect x="1" y="1" width="18" height="12" rx="1" fill={fond} stroke="#22303c" strokeWidth="2" strokeDasharray={pointille ? '3.5 2' : undefined} /></svg>
const VUS: Record<Exclude<VuFiltre, ''>, string> = { NOUS: 'Notre enseigne', CONCURRENT: 'Un concurrent', JAMAIS: 'Rien de noté' }

const URL_SOCLE = '/api/super/affichage/panneaux'
/** Console : le même parc que chez une enseigne, avec les panneaux communs seulement. */
export function PanneauxSocle() {
  const [espace, setEspace] = useState<EspaceAffichage | null>(null), [erreur, setErreur] = useState('')
  const lire = useCallback(async (signal?: AbortSignal) => {
    const r = await fetch(URL_SOCLE, { cache: 'no-store', signal }), d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Panneaux indisponibles.')
    setEspace(d); setErreur('')
  }, [])
  useEffect(() => { const c = new AbortController(); lire(c.signal).catch(e => { if (!c.signal.aborted) setErreur(e.message) }); return () => c.abort() }, [lire])
  return <div className="space-y-4">
    <ModuleHeader title="Affichage urbain" icon={Megaphone} description="Panneaux communs livrés par les régies : position, orientation, direction, éclairage et hauteur." />
    <div>{erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); lire().catch(e => setErreur(e.message)) }}>Réessayer</Button></p>
      : espace ? <Panneaux espace={espace} socle recharger={() => lire()} /> : <p role="status" className={styles.vide}>Chargement…</p>}</div>
  </div>
}

export function Panneaux({ espace, socle, recharger }: { espace: EspaceAffichage; socle: boolean; recharger: () => Promise<void> }) {
  const { nom } = useLieux(), { droits } = espace, auteur = useAppStore(s => s.session?.name) ?? 'Utilisateur', [deplie, setDeplie] = useState<string | null>(null)
  const [gouvernorat, setGouvernorat] = useState(''), [regie, setRegie] = useState(''), [format, setFormat] = useState(''), [autour, setAutour] = useState<Voisinage>(''), [rayon, setRayon] = useState<number>(1), [vu, setVu] = useState<VuFiltre>(''), [aCompleter, setACompleter] = useState(false), [recherche, setRecherche] = useState('')
  const [fond, setFond] = useState<BasemapId>('blackbaril'), [voirStations, setVoirStations] = useState(true), [cadrage, setCadrage] = useState(0), [ouvert, setOuvert] = useState<string | null>(null), [message, setMessage] = useState('')
  const [saisie, setSaisie] = useState<Panneau | 'NOUVEAU' | null>(null), [point, setPoint] = useState<Point | null>(null)
  const mesures = useMemo(() => new Map(espace.panneaux.map(p => [p.id, stationsAutour(p, espace.stations)])), [espace])
  const choix = (lire: (p: Panneau) => string) => [...new Set(espace.panneaux.map(lire))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  const base = useMemo(() => espace.panneaux.filter(p => (!gouvernorat || p.gouvernorat === gouvernorat) && (!regie || p.regie === regie) && (!format || formatDe(p) === format) && vuCorrespond(p, vu, espace.marque) && (!aCompleter || p.faces.some(f => manquesDe(f).length > 0))
    && (!recherche.trim() || cle(`${p.code} ${p.repere} ${p.regie} ${nom(p.delegation)} ${p.faces.map(f => `${f.code} ${f.direction}`).join(' ')}`).includes(cle(recherche.trim())))), [espace, gouvernorat, regie, format, vu, aCompleter, recherche, nom])
  const compte = (v: Exclude<Voisinage, ''>) => base.filter(p => voisinage(mesures.get(p.id)!, rayon) === v).length
  const liste = useMemo(() => base.filter(p => !autour || voisinage(mesures.get(p.id)!, rayon) === autour), [base, autour, rayon, mesures]), choisi = espace.panneaux.find(p => p.id === ouvert)
  const lieu = (p: Panneau) => [nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', '), filtrer = <T,>(f: (v: T) => void) => (v: T) => { f(v); setOuvert(null); setCadrage(c => c + 1) }
  const exporter = (quoi: 'pdf' | 'excel') => { const dire = (c: string) => nom(c) || c; toast.promise(Promise.resolve(quoi === 'pdf' ? pdfPanneaux(liste, espace.stations, dire, espace.enseigne, auteur) : telechargerClasseur('black-baril-panneaux.xlsx', [feuillePanneaux(liste, espace.stations, dire)])), { loading: 'Préparation du fichier…', success: 'Fichier téléchargé.', error: 'Le fichier n’a pas pu être produit.' }) }
  const saisir = (p: Panneau | 'NOUVEAU') => { setMessage(''); setPoint(p === 'NOUVEAU' ? null : p.point); if (p === 'NOUVEAU') setOuvert(null); setSaisie(p) }
  const fermer = () => { setSaisie(null); setPoint(null) }, ouvrir = (id: string) => { if (!saisie) { setMessage(''); setOuvert(id) } }

  return <div className={styles.page}>
    {message && <p role="status" className={styles.message}>{message}</p>}
    {socle && !droits.modifier && <p className={styles.message}>Consultation seule : activez la double authentification (2FA) de votre compte pour corriger un panneau.</p>}
    <div className={styles.filtres} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => filtrer(setGouvernorat)(e.target.value)}><option value="">Tous les gouvernorats</option>{choix(p => p.gouvernorat).map(g => [g, nom(g)]).sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([g, n]) => <option key={g} value={g}>{n}</option>)}</select></label>
      <label>Régie<select value={regie} onChange={e => filtrer(setRegie)(e.target.value)}><option value="">Toutes les régies</option>{choix(p => p.regie).map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Format<select value={format} onChange={e => filtrer(setFormat)(e.target.value)}><option value="">Tous les formats</option>{choix(formatDe).map(f => <option key={f}>{f}</option>)}</select></label>
      {socle ? <label>Relevé<select value={aCompleter ? '1' : ''} onChange={e => filtrer(setACompleter)(e.target.value === '1')}><option value="">Tous les panneaux</option><option value="1">À compléter</option></select></label>
        : <><label>Stations autour<select value={autour} onChange={e => filtrer(setAutour)(e.target.value as Voisinage)}><option value="">Toutes les situations</option>{Object.entries(VOISINAGES).map(([k, v]) => <option key={k} value={k}>{v} ({compte(k as keyof typeof VOISINAGES)})</option>)}</select></label>
          <label>À moins de<select value={rayon} onChange={e => filtrer(setRayon)(Number(e.target.value))}>{RAYONS.map(r => <option key={r} value={r}>{distance(r)}</option>)}</select></label>
          <label>Vu affiché<select value={vu} onChange={e => filtrer(setVu)(e.target.value as VuFiltre)}><option value="">Tous</option>{Object.entries(VUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></>}
      <label>Recherche<input type="search" value={recherche} placeholder="Code, adresse, direction" onChange={e => setRecherche(e.target.value)} /></label>
    </div>
    <section className={styles.zone} aria-label="Carte des panneaux">
      <div className={styles.barre}>
        <div className={styles.couches}>{droits.creer && <Button size="sm" disabled={!!saisie} onClick={() => saisir('NOUVEAU')}><Plus aria-hidden />Ajouter un panneau repéré</Button>}
          <label><input type="checkbox" checked={voirStations} onChange={e => setVoirStations(e.target.checked)} />Stations</label></div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          {droits.exporter && <><Button size="sm" variant="outline" disabled={!liste.length} onClick={() => exporter('pdf')}><FileText aria-hidden />PDF</Button><Button size="sm" variant="outline" disabled={!liste.length} onClick={() => exporter('excel')}><Sheet aria-hidden />Excel</Button></>}
          <Button size="sm" variant="outline" onClick={() => { setOuvert(null); setCadrage(c => c + 1) }}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={saisie ? true : undefined}>
          <PanneauxMap fond={fond} panneaux={liste} stations={voirStations ? espace.stations : []} ouvert={ouvert} cible={liste.length > 0} cadrage={cadrage} brouillon={point} placement={!!saisie} onPanneau={ouvrir} onPlacer={setPoint} />
          {saisie && !point && <p className={styles.consigne}>Cliquez à l’endroit exact.</p>}
          <div className={styles.legende} aria-label="Légende"><strong>Panneaux</strong>{!socle && <><span><Planche fond="#8a9ab5" />Couleur : l’enseigne vue dessus</span><span><Planche fond="#aab3bb" />Autre annonceur, vide ou retiré</span></>}<span><Planche fond="#fff" />{socle ? 'Panneau commun' : 'Rien de noté'}</span>{!socle && <span><Planche fond="#fff" pointille />Repéré par vous</span>}</div>
        </div>
        <aside className={styles.cote} aria-label={saisie ? 'Saisie' : 'Fiche'}>
          {saisie ? <SaisiePanneau key={saisie === 'NOUVEAU' ? 'nouveau' : saisie.id} panneau={saisie === 'NOUVEAU' ? null : saisie} panneaux={espace.panneaux} socle={socle} enseigne={espace.enseigne} marque={espace.marque} point={point} onPoint={setPoint} onFermer={fermer} onFait={async (dit, id) => { await recharger(); fermer(); setOuvert(id); setMessage(dit) }} />
            : choisi ? <FichePanneau key={`${choisi.id}:${choisi.version}:${choisi.versionConstats}`} panneau={choisi} espace={espace} socle={socle} lieu={lieu(choisi)} modifier={() => saisir(choisi)} fermer={() => setOuvert(null)} fait={async (dit, garder) => { await recharger(); if (!garder) setOuvert(null); setMessage(dit) }} />
              : <><header className={styles.fiche}><div><p>{nombre(liste.length)} panneau{liste.length > 1 ? 'x' : ''}, {nombre(liste.reduce((n, p) => n + p.faces.length, 0))} faces</p><h2>{gouvernorat ? nom(gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
                {socle ? <dl className={styles.chiffres}>{(['orientation', 'direction', 'éclairage', 'hauteur'] as const).map(m => <div key={m}><dt>Faces sans {m}</dt><dd>{liste.flatMap(p => p.faces).filter(f => manquesDe(f).includes(m)).length}</dd></div>)}</dl>
                  : <dl className={styles.chiffres}>{(Object.keys(VOISINAGES) as (keyof typeof VOISINAGES)[]).map(k => <div key={k}><dt>{VOISINAGES[k]} à {distance(rayon)}</dt><dd>{compte(k)}</dd></div>)}<div><dt>Notre affiche vue</dt><dd>{base.filter(p => vuCorrespond(p, 'NOUS', espace.marque)).length}</dd></div></dl>}
                <div className={styles.corps}><p>{liste.length ? 'Choisissez un panneau sur la carte ou dans la liste.' : 'Aucun panneau dans cette sélection.'}</p>
                  {!socle && <p className={styles.aide}>Vous voyez votre affiche, ou celle d’un concurrent, sur un panneau qui n’est pas ici ? Ajoutez-le : il reste chez vous.</p>}</div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="panneaux-liste"><h2 id="panneaux-liste" className={styles.titre}>Liste des panneaux</h2>
      {liste.length ? <div className={tables.scroll} style={{ maxHeight: 620, overflowY: 'auto' }}><table className={tables.table}><thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr><th aria-label="Développer" />{['Panneau', 'Régie et format', 'Lieu', 'Passages déclarés par jour', ...(socle ? ['À relever'] : ['Notre station', 'Concurrent le plus proche', 'Vu affiché'])].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{liste.map(p => { const m = mesures.get(p.id)!, vus = affichesActuelles(p), ici = deplie === p.id; return <Fragment key={p.id}><tr data-expanded={ici || ouvert === p.id}>
          <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${p.code}`} aria-expanded={ici} onClick={() => setDeplie(ici ? null : p.id)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
          <td><button type="button" className={styles.lien} onClick={() => ouvrir(p.id)}>{p.code}</button><small>{p.faces.length > 1 ? `Faces ${p.faces.map(f => f.code).join(', ')}` : p.faces[0].code !== p.code ? `Face ${p.faces[0].code}` : 'Une face'}</small></td><td>{p.regie || '—'}<small>{formatDe(p)}</small></td><td>{lieu(p)}<small>{p.repere}</small></td>
          <td className={tables.nombre}>{p.faces.map(f => f.passages === null ? '—' : nombre(f.passages)).join(' / ')}</td>
          {socle ? <td>{[...new Set(p.faces.flatMap(manquesDe))].join(', ') || 'Complet'}</td> : <><td>{m.notre ? `${casseNomStation(m.notre.station.name)} · ${distance(m.notre.km)}` : '—'}</td><td>{m.concurrent ? `${m.concurrent.station.brandName} · ${distance(m.concurrent.km)}` : '—'}</td><td>{vus.length ? vus.map(c => <span key={c.id} className="block">{direConstat(c)}, le {jourDit(c.le)}</span>) : '—'}</td></>}</tr>{ici && <tr className={tables.nested}><td colSpan={socle ? 6 : 8}><div className={tables.trouDetail}>
            <table className={tables.trouStations}><thead><tr>{['Face', 'Regarde vers', 'Conducteurs vers', 'Éclairage', 'Passages / jour', ...(socle ? [] : ['Vu affiché'])].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{p.faces.map(f => { const c = vus.find(x => x.faceId === f.id); return <tr key={f.id}><td><strong>{f.code}</strong></td><td>{f.orientation ? ORIENTATIONS[f.orientation] : 'À relever'}{f.parNous && <small>noté par vous</small>}</td><td>{f.direction || 'À relever'}</td><td>{f.eclairage ? ECLAIRAGES[f.eclairage] : 'À relever'}</td><td className={tables.nombre}>{f.passages === null ? '—' : nombre(f.passages)}</td>{!socle && <td>{c ? <>{direConstat(c)}<small>le {jourDit(c.le)}</small></> : '—'}</td>}</tr> })}</tbody></table>
            <table className={tables.trouStations}><thead><tr><th>Stations autour</th><th>À vol d’oiseau</th></tr></thead><tbody>{m.proches.slice(0, 5).map(x => <tr key={x.station.id} data-reference={x.station.own}><td><span className={tables.trouNom}><BrandLogo slug={x.station.brandSlug} name={x.station.brandName} decorative /><span>{casseNomStation(x.station.name)}<small>{x.station.brandName}</small></span></span></td><td className={tables.nombre}>{distance(x.km)}</td></tr>)}</tbody></table>
          </div></td></tr>}</Fragment> })}</tbody></table></div>
        : <p className={styles.vide}>Aucun panneau dans cette sélection.</p>}
      <p className={styles.aide}>Les passages sont ceux que la régie déclare : ils ne sont pas mesurés, et ceux d’un même axe ne s’additionnent pas.</p>
    </section>
  </div>
}
