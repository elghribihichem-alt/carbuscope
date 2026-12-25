'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Crosshair, FileText, Map as Carte, Megaphone, Plus, Sheet, Table2 } from 'lucide-react'
import { toast } from 'sonner'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { afficheDe, formatDe, manquesDe, vuCorrespond, type EspaceAffichage, type Panneau, type VuFiltre } from '@/lib/affichage'
import { feuillePanneaux, pdfPanneaux, telechargerClasseur } from '@/lib/affichage-exports'
import { autourDe, RAYONS, sensUtiles, voisinage, VOISINAGES, type Voisinage } from '@/lib/campagnes'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { distance, nombre, type Point, type StationCarte } from '@/lib/stations-carte'
import { useAppStore } from '@/store/app-store'
import propres from './affichage.module.css'
import { FichePanneau } from './fiche-panneau'
import { SaisiePanneau } from './saisie-panneau'
import type { NoterOrientation } from './table-faces'
import { TableauParc, TRIS, type Tri } from './tableau-parc'
import { useVues, type Lecture } from './use-vues'

const PanneauxMap = dynamic(() => import('./panneaux-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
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
      : espace ? <Socle espace={espace} recharger={() => lire()} /> : <p role="status" className={styles.vide}>Chargement…</p>}</div>
  </div>
}
const Socle = ({ espace, recharger }: { espace: EspaceAffichage; recharger: () => Promise<void> }) => <Panneaux espace={espace} socle lecture={useVues(espace)} recharger={recharger} />

export function Panneaux({ espace, socle, lecture, noter, recharger }: { espace: EspaceAffichage; socle: boolean; lecture: Lecture; noter?: NoterOrientation; recharger: () => Promise<void> }) {
  const { nom } = useLieux(), { droits } = espace, { vues, routes } = lecture, calcul = routes === 'CHARGEMENT', auteur = useAppStore(s => s.session?.name) ?? 'Utilisateur', dire = useCallback((c: string) => nom(c) || c, [nom])
  const [affichage, setAffichage] = useState<'TABLEAU' | 'CARTE'>('TABLEAU'), [deplie, setDeplie] = useState<string | null>(null), [tri, setTri] = useState<Tri>('lieu')
  const [gouvernorat, setGouvernorat] = useState(''), [regie, setRegie] = useState(''), [format, setFormat] = useState(''), [autour, setAutour] = useState<Voisinage | ''>(''), [rayon, setRayon] = useState<number>(1), [vu, setVu] = useState<VuFiltre>(''), [aCompleter, setACompleter] = useState(false), [recherche, setRecherche] = useState('')
  const [fond, setFond] = useState<BasemapId>('blackbaril'), [voirStations, setVoirStations] = useState(true), [cadrage, setCadrage] = useState(0), [ouvert, setOuvert] = useState<string | null>(null), [message, setMessage] = useState('')
  const [saisie, setSaisie] = useState<Panneau | 'NOUVEAU' | null>(null), [point, setPoint] = useState<Point | null>(null)
  const choix = (lire: (p: Panneau) => string) => [...new Set(espace.panneaux.map(lire))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  // Tout se compte par face, dans le tableau comme sur la carte.
  const lignes = useMemo(() => vues.map(vue => ({ vue, autour: autourDe(vue) })), [vues])
  const base = useMemo(() => lignes.filter(({ vue: { panneau: p, face: f } }) => (!gouvernorat || p.gouvernorat === gouvernorat) && (!regie || p.regie === regie) && (!format || formatDe(p) === format) && vuCorrespond(afficheDe(p, f.id), vu, espace.marque) && (!aCompleter || manquesDe(f).length > 0)
    && (!recherche.trim() || cle(`${p.code} ${p.repere} ${p.regie} ${nom(p.delegation)} ${nom(p.gouvernorat)} ${f.code} ${f.direction}`).includes(cle(recherche.trim())))), [lignes, espace.marque, gouvernorat, regie, format, vu, aCompleter, recherche, nom])
  const compte = (v: Voisinage) => base.filter(l => voisinage(l.autour, rayon) === v).length
  const liste = useMemo(() => base.filter(l => !autour || voisinage(l.autour, rayon) === autour), [base, autour, rayon]), panneaux = useMemo(() => [...new Set(liste.map(l => l.vue.panneau))], [liste])
  const choisi = espace.panneaux.find(p => p.id === ouvert), siennes = useMemo(() => vues.filter(v => v.panneau.id === ouvert), [vues, ouvert])
  const trajet = useMemo(() => { const m = new Map<string, StationCarte>(), sens = siennes.flatMap(v => sensUtiles(v).map(s => ({ v, s }))); for (const { s } of sens) for (const a of [...s.avant, ...(s.notre ? [s.notre] : [])]) m.set(a.station.id, a.station); return { trajets: sens.map(({ v, s }) => ({ points: s.trace, sur: Boolean(v.face.orientation) })), rencontrees: [...m.values()] } }, [siennes])
  const lieu = (p: Panneau) => [nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', '), filtrer = <T,>(f: (v: T) => void) => (v: T) => { f(v); setOuvert(null); setCadrage(c => c + 1) }
  const exporter = (quoi: 'pdf' | 'excel') => { const v = liste.map(l => l.vue); toast.promise(Promise.resolve(quoi === 'pdf' ? pdfPanneaux(v, dire, espace.enseigne, auteur) : telechargerClasseur('black-baril-panneaux.xlsx', [feuillePanneaux(v, dire)])), { loading: 'Préparation du fichier…', success: 'Fichier téléchargé.', error: 'Le fichier n’a pas pu être produit.' }) }
  const saisir = (p: Panneau | 'NOUVEAU') => { setMessage(''); setPoint(p === 'NOUVEAU' ? null : p.point); if (p === 'NOUVEAU') setOuvert(null); setSaisie(p); setAffichage('CARTE') }
  const fermer = () => { setSaisie(null); setPoint(null) }, ouvrir = (id: string) => { if (!saisie) { setMessage(''); setOuvert(id) } }
  const compter = (n: number, mot: string, pluriel = 's') => `${nombre(n)} ${mot}${n > 1 ? pluriel : ''}`

  return <div className={styles.page}>
    {message && <p role="status" className={styles.message}>{message}</p>}
    {socle && !droits.modifier && <p className={styles.message}>Consultation seule : activez la double authentification (2FA) de votre compte pour corriger un panneau.</p>}
    <div className={propres.tete}>
      <span className={propres.groupe} role="group" aria-label="Affichage"><Button size="sm" variant="outline" aria-pressed={affichage === 'TABLEAU'} disabled={!!saisie} onClick={() => setAffichage('TABLEAU')}><Table2 aria-hidden />Tableau</Button><Button size="sm" variant="outline" aria-pressed={affichage === 'CARTE'} onClick={() => setAffichage('CARTE')}><Carte aria-hidden />Carte</Button>
        <strong style={{ marginLeft: 8 }}>{compter(liste.length, 'face')} sur {compter(panneaux.length, 'panneau', 'x')}</strong></span>
      <span className={propres.groupe}>{droits.creer && <Button size="sm" disabled={!!saisie} onClick={() => saisir('NOUVEAU')}><Plus aria-hidden />Ajouter un panneau repéré</Button>}
        {droits.exporter && <><Button size="sm" variant="outline" disabled={!liste.length || calcul} onClick={() => exporter('pdf')}><FileText aria-hidden />PDF</Button><Button size="sm" variant="outline" disabled={!liste.length || calcul} onClick={() => exporter('excel')}><Sheet aria-hidden />Excel</Button></>}</span>
    </div>
    <div className={styles.filtres} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => filtrer(setGouvernorat)(e.target.value)}><option value="">Tous les gouvernorats</option>{choix(p => p.gouvernorat).map(g => [g, nom(g)]).sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([g, n]) => <option key={g} value={g}>{n}</option>)}</select></label>
      <label>Régie<select value={regie} onChange={e => filtrer(setRegie)(e.target.value)}><option value="">Toutes les régies</option>{choix(p => p.regie).map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Format<select value={format} onChange={e => filtrer(setFormat)(e.target.value)}><option value="">Tous les formats</option>{choix(formatDe).map(f => <option key={f}>{f}</option>)}</select></label>
      {socle ? <label>Relevé<select value={aCompleter ? '1' : ''} onChange={e => filtrer(setACompleter)(e.target.value === '1')}><option value="">Toutes les faces</option><option value="1">À compléter</option></select></label>
        : <><label>Première station<select value={autour} disabled={calcul} onChange={e => filtrer(setAutour)(e.target.value as Voisinage | '')}><option value="">Toutes les situations</option>{(Object.keys(VOISINAGES) as Voisinage[]).map(k => <option key={k} value={k}>{VOISINAGES[k]} ({compte(k)})</option>)}</select></label>
          <label>Par la route, à moins de<select value={rayon} disabled={calcul} onChange={e => filtrer(setRayon)(Number(e.target.value))}>{RAYONS.map(r => <option key={r} value={r}>{distance(r)}</option>)}</select></label>
          <label>Vu affiché<select value={vu} onChange={e => filtrer(setVu)(e.target.value as VuFiltre)}><option value="">Tous</option>{Object.entries(VUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></>}
      <label>Recherche<input type="search" value={recherche} placeholder="Code, adresse, direction" onChange={e => setRecherche(e.target.value)} /></label>
      {affichage === 'TABLEAU' && <label>Classer par<select value={tri} onChange={e => setTri(e.target.value as Tri)}>{(Object.keys(TRIS) as Tri[]).filter(k => !socle || !['notre', 'concurrent'].includes(k)).map(k => <option key={k} value={k}>{TRIS[k].libelle}</option>)}</select></label>}
    </div>
    {routes === 'ABSENTES' && <p role="alert" className={styles.erreur}>Le réseau routier n’a pas pu être chargé : aucune distance par la route. Rechargez la page.</p>}
    {!socle && !espace.stationsDisponibles && <p className={styles.alerte}>Sans le droit de consulter Mes stations, aucune station n’est montrée.</p>}
    {affichage === 'TABLEAU' ? <TableauParc lignes={liste} tri={tri} nom={dire} socle={socle} calcul={calcul} deplie={deplie} deplier={setDeplie} noter={noter} voir={id => { ouvrir(id); setAffichage('CARTE') }} />
      : <section className={`${styles.zone} ${propres.grandeCarte}`} aria-label="Carte des panneaux">
      <div className={styles.barre}>
        <div className={styles.couches}><label><input type="checkbox" checked={voirStations} onChange={e => setVoirStations(e.target.checked)} />Stations</label><span className={styles.aide}>{choisi ? 'Le trait suit la route du conducteur ; en pointillé, le sens est à confirmer.' : 'Choisissez un panneau pour voir la route du conducteur.'}</span></div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          <Button size="sm" variant="outline" onClick={() => { setOuvert(null); setCadrage(c => c + 1) }}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={saisie ? true : undefined}>
          <PanneauxMap fond={fond} panneaux={panneaux} stations={voirStations ? espace.stations : []} ouvert={ouvert} cible={panneaux.length > 0} cadrage={cadrage} brouillon={point} placement={!!saisie} trajet={choisi && !saisie ? trajet : undefined} onPanneau={ouvrir} onPlacer={setPoint} />
          {saisie && !point && <p className={styles.consigne}>Cliquez à l’endroit exact.</p>}
          <div className={styles.legende} aria-label="Légende"><strong>Panneaux</strong>{!socle && <><span><Planche fond="#8a9ab5" />Couleur : l’enseigne vue dessus</span><span><Planche fond="#aab3bb" />Autre annonceur, vide ou retiré</span></>}<span><Planche fond="#fff" />{socle ? 'Panneau commun' : 'Rien de noté'}</span>{!socle && <span><Planche fond="#fff" pointille />Repéré par vous</span>}</div>
        </div>
        <aside className={styles.cote} aria-label={saisie ? 'Saisie' : 'Fiche'}>
          {saisie ? <SaisiePanneau key={saisie === 'NOUVEAU' ? 'nouveau' : saisie.id} panneau={saisie === 'NOUVEAU' ? null : saisie} panneaux={espace.panneaux} socle={socle} enseigne={espace.enseigne} marque={espace.marque} point={point} onPoint={setPoint} onFermer={fermer} onFait={async (dit, id) => { await recharger(); fermer(); setOuvert(id); setMessage(dit) }} />
            : choisi ? <FichePanneau key={`${choisi.id}:${choisi.version}:${choisi.versionConstats}`} panneau={choisi} vues={siennes} calcul={calcul} espace={espace} socle={socle} lieu={lieu(choisi)} modifier={() => saisir(choisi)} fermer={() => setOuvert(null)} dansTableau={liste.some(l => l.vue.panneau === choisi) ? () => { setDeplie(siennes[0]?.cle ?? null); setAffichage('TABLEAU') } : undefined} fait={async (dit, garder) => { await recharger(); if (!garder) setOuvert(null); setMessage(dit) }} />
              : <><header className={styles.fiche}><div><p>{compter(panneaux.length, 'panneau', 'x')}, {compter(liste.length, 'face')}</p><h2>{gouvernorat ? nom(gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
                {socle ? <dl className={styles.chiffres}>{(['orientation', 'direction', 'éclairage', 'hauteur'] as const).map(m => <div key={m}><dt>Faces sans {m}</dt><dd>{liste.filter(l => manquesDe(l.vue.face).includes(m)).length}</dd></div>)}</dl>
                  : <dl className={styles.chiffres}>{(Object.keys(VOISINAGES) as Voisinage[]).map(k => <div key={k}><dt>{VOISINAGES[k]}{k === 'HORS_ROUTE' ? '' : ` à ${distance(rayon)} par la route`}</dt><dd>{calcul ? '…' : compte(k)}</dd></div>)}<div><dt>Notre affiche vue</dt><dd>{base.filter(l => vuCorrespond(afficheDe(l.vue.panneau, l.vue.face.id), 'NOUS', espace.marque)).length}</dd></div></dl>}
                <div className={styles.corps}><p>{liste.length ? 'Choisissez un panneau sur la carte.' : 'Aucune face dans cette sélection.'}</p>
                  {!socle && <p className={styles.aide}>Nombres de faces. Vous voyez votre affiche, ou celle d’un concurrent, sur un panneau qui n’est pas ici ? Ajoutez-le : il reste chez vous.</p>}</div></>}
        </aside>
      </div>
    </section>}
    <p className={styles.aide}>« ≈ » : orientation à relever, la distance est à confirmer. Distances par la route, sens uniques compris, sur 8 km au plus. Les petites rues de quartier ne sont pas dans le fichier routier : une distance peut être un peu trop longue. Les passages sont déclarés par la régie, pas mesurés ; ceux d’un même axe ne s’additionnent pas.</p>
  </div>
}
