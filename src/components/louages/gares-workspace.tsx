'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Bus, ClipboardList, Crosshair, Download, X } from 'lucide-react'
import { ModuleHeader } from '@/components/shell/module-page'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { analyserGares, compterLectures, garesCsv, LECTURES, POSITIONS, RAYON_DEPART_KM, RAYON_FICHE_KM, RAYONS_KM, stationsEnquete, type EspaceGares, type Lecture, type LigneGare } from '@/lib/gares-louages'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { canPrepareLouageSurvey, type LouageMissionIntent } from '@/lib/missions-v2/louage-handoff'
import { distance, type StationCarte } from '@/lib/stations-carte'
import { allows } from '@/lib/tenant/matrix-policy'
import { useAppStore } from '@/store/app-store'
import { COULEUR_LECTURE } from './lectures'
import { StationSurveyObservations } from './station-survey-observations'

const GaresMap = dynamic(() => import('./gares-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const ORDRE: Lecture[] = ['ABSENTE', 'DISPUTEE', 'EN_TETE', 'VIDE', 'NON_MESUREE']

export function GaresWorkspace() {
  const [espace, setEspace] = useState<EspaceGares | null>(null), [erreur, setErreur] = useState(''), [essai, setEssai] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    fetch('/api/louages', { cache: 'no-store', signal: c.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'Gares indisponibles.'); return d as EspaceGares })
      .then(setEspace).catch(e => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [essai])
  if (espace) return <Gares espace={espace} />
  return <div className="bb-module-page"><ModuleHeader title="Gares de louages" icon={Bus} />
    {erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); setEssai(essai + 1) }}>Réessayer</Button></p> : <p role="status" className={styles.vide}>Chargement…</p>}</div>
}

function Gares({ espace }: { espace: EspaceGares }) {
  const { nom } = useLieux(), session = useAppStore(s => s.session)
  const [gouvernorat, setGouvernorat] = useState(''), [lecture, setLecture] = useState<Lecture | ''>(''), [rayon, setRayon] = useState<number>(RAYON_DEPART_KM)
  const [couches, setCouches] = useState({ stations: true, trace: false }), [fond, setFond] = useState<BasemapId>('blackbaril'), [cadrage, setCadrage] = useState(0)
  const [gareId, setGare] = useState<string | null>(null), [stationId, setStation] = useState<string | null>(null), [erreur, setErreur] = useState('')
  const lectures = LECTURES(espace.enseigne)
  const territoire = useMemo(() => analyserGares(espace.gares.filter(g => !gouvernorat || g.gouvernorat === gouvernorat), espace.stations, rayon), [espace, gouvernorat, rayon])
  const totaux = compterLectures(territoire), lignes = useMemo(() => territoire.filter(l => !lecture || l.lecture === lecture).sort((a, b) => ORDRE.indexOf(a.lecture) - ORDRE.indexOf(b.lecture) || a.gare.nom.localeCompare(b.gare.nom, 'fr')), [territoire, lecture])
  const gouvernorats = useMemo(() => [...new Set(espace.gares.map(g => g.gouvernorat))].map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const ligne = territoire.find(l => l.gare.id === gareId), station = espace.stations.find(s => s.id === stationId)
  const recadrer = () => { setGare(null); setStation(null); setCadrage(c => c + 1) }
  const choisir = (id: string) => { setErreur(''); setStation(null); setGare(id) }

  function preparer(l: LigneGare, formulaire: 'STATION' | 'DRIVERS') {
    const acteur = useAppStore.getState().session, stations = stationsEnquete(l, rayon)
    if (!canPrepareLouageSurvey(acteur)) { setErreur('Préparer une enquête demande les droits Missions › Administrer et Modifier.'); return }
    if (!stations.length) { setErreur('Aucune station à enquêter autour de cette gare.'); return }
    const intent: LouageMissionIntent = {
      source: 'LOUAGE_DIAGNOSTIC', tenantId: acteur.tenantId, userId: acteur.id, matrixRevision: acteur.matrix!.revision, createdAt: new Date().toISOString(), stationIds: stations.map(s => s.id), surveyForm: formulaire,
      title: `Enquête louages · gare de ${l.gare.nom}`.slice(0, 140),
      instructions: [
        `Objectif : savoir où les louages de la gare de ${l.gare.nom} prennent leur carburant, et pourquoi.`,
        `${stations.length} station(s) proposée(s), à moins de ${distance(rayon)} de la gare à vol d’oiseau${stations.length === 1 && l.voisines[0]?.km > rayon ? ' ; à défaut, la plus proche' : ''}.`,
        formulaire === 'STATION' ? 'Formulaire : comptage en station. Relever les entrées de louages, les pleins et les litres documentés.' : 'Formulaire : habitudes des chauffeurs. Un chauffeur répond une seule fois ; chaque répartition totalise l’échantillon.',
        'Compléter la période, les créneaux et les intervenants avant l’enregistrement.',
      ].join('\n'),
    }
    const store = useAppStore.getState()
    store.setLouageMissionIntent(intent); store.setNav('espace', 'portail'); store.setNav('portail', 'terrain')
  }
  function exporter() {
    const url = URL.createObjectURL(new Blob([garesCsv(lignes, espace.enseigne, rayon, code => nom(code) || code)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a')
    a.href = url; a.download = 'black-baril-gares-de-louages.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div className={`bb-module-page ${styles.page}`}>
    <ModuleHeader title="Gares de louages" icon={Bus} description="Quelles stations sont près des louages, et où votre enseigne manque."
      actions={espace.exporter && <Button variant="outline" size="sm" disabled={!lignes.length} onClick={exporter}><Download aria-hidden />Exporter (CSV)</Button>} />
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    {!espace.stationsDisponibles && <p className={styles.message}>Le droit de consulter Mes stations est nécessaire pour mesurer les distances.</p>}
    <div className={styles.filtres}>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => { setGouvernorat(e.target.value); recadrer() }}><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Autour de la gare<select value={rayon} onChange={e => setRayon(Number(e.target.value))}>{RAYONS_KM.map(r => <option key={r} value={r}>À moins de {distance(r)}</option>)}</select></label>
      <label>Situation<select value={lecture} onChange={e => { setLecture(e.target.value as Lecture | ''); recadrer() }}><option value="">Toutes ({territoire.length})</option>{ORDRE.map(l => <option key={l} value={l}>{lectures[l].libelle} ({totaux[l]})</option>)}</select></label>
    </div>
    <section className={styles.zone} aria-label="Carte des gares de louages">
      <div className={styles.barre}>
        <div className={styles.couches}>{([['stations', 'Stations'], ['trace', 'Trajet Kairouan – Sousse (partiel)']] as const).map(([cle, titre]) => <label key={cle}><input type="checkbox" checked={couches[cle]} onChange={e => setCouches({ ...couches, [cle]: e.target.checked })} />{titre}</label>)}</div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          <Button size="sm" variant="outline" onClick={recadrer}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte}>
          <GaresMap fond={fond} lignes={lignes} stations={espace.stations} enseigne={espace.enseigne} couches={couches} cible={Boolean(gouvernorat || lecture)} gare={gareId} station={stationId} cadrage={cadrage} onGare={choisir} onStation={id => setStation(id)} />
          <div className={styles.legende} aria-label="Légende"><strong>Gares de louages</strong>{ORDRE.map(l => <span key={l}><i style={{ background: COULEUR_LECTURE[l], borderRadius: 3, border: l === 'NON_MESUREE' ? '1px dashed var(--c-ink)' : undefined }} />{lectures[l].libelle}</span>)}</div>
        </div>
        <aside className={styles.cote} aria-label="Fiche">
          {station ? <FicheStation station={station} gouvernorat={nom(station.gouvernorat)} lire={allows(session?.matrix, 'missions', 'read')} fermer={() => setStation(null)} />
            : ligne ? <FicheGare ligne={ligne} enseigne={espace.enseigne} rayon={rayon} lieu={[nom(ligne.gare.delegation), nom(ligne.gare.gouvernorat)].filter(Boolean).join(', ')} fermer={() => setGare(null)} voirStation={s => setStation(s.id)}
              preparer={canPrepareLouageSurvey(session) ? f => preparer(ligne, f) : undefined} />
              : <><header className={styles.fiche}><div><p>À moins de {distance(rayon)} des gares</p><h2>{gouvernorat ? nom(gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
                <dl className={styles.chiffres}>{(['ABSENTE', 'DISPUTEE', 'EN_TETE', 'VIDE'] as Lecture[]).map(l => <div key={l} title={lectures[l].aide}><dt>{lectures[l].libelle}</dt><dd>{totaux[l]}</dd></div>)}</dl>
                <div className={styles.corps}><p>Choisissez une gare sur la carte ou dans la liste.</p>
                  <p className={styles.aide}>{territoire.length} gares recensées{totaux.NON_MESUREE ? `, dont ${totaux.NON_MESUREE} à corriger, hors calcul` : ''}. Distances à vol d’oiseau : elles disent qui est près, pas où les chauffeurs font le plein. Une enquête terrain peut le dire.</p></div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="gares-liste"><h2 id="gares-liste" className={styles.titre}>Liste des gares</h2>
      {lignes.length ? <div className={styles.tableau}><table><thead><tr>{['Gare', 'Gouvernorat', 'Situation', 'Station la plus proche', `${espace.enseigne} la plus proche`, `${espace.enseigne} à moins de ${distance(rayon)}`, `Autres à moins de ${distance(rayon)}`].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{lignes.map(l => <tr key={l.gare.id} data-actif={gareId === l.gare.id || undefined}>
          <td><button type="button" className={styles.lien} onClick={() => choisir(l.gare.id)}>{l.gare.nom}</button>{l.gare.position !== 'RECUE' && <small className={styles.aide}> {POSITIONS[l.gare.position]}</small>}</td><td>{nom(l.gare.gouvernorat)}</td>
          <td className={styles.nombre} title={lectures[l.lecture].aide}><i style={{ background: COULEUR_LECTURE[l.lecture], borderRadius: 3 }} />{lectures[l.lecture].libelle}</td>
          <td>{l.proche ? `${l.proche.station.brandName} · ${distance(l.proche.km)}` : '—'}</td><td>{l.mienne ? `${l.mienne.station.name} · ${distance(l.mienne.km)}` : '—'}</td><td>{l.lecture === 'NON_MESUREE' ? '—' : l.miennes}</td><td>{l.lecture === 'NON_MESUREE' ? '—' : l.autres}</td></tr>)}</tbody></table></div>
        : <p className={styles.vide}>Aucune gare dans cette sélection.</p>}
    </section>
  </div>
}

const Tete = ({ sur, titre, fermer }: { sur: string; titre: string; fermer: () => void }) => <header className={styles.fiche}><div><p>{sur}</p><h2>{titre}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>

function FicheGare({ ligne: { gare, voisines, lecture, mienne }, enseigne, rayon, lieu, fermer, voirStation, preparer }: { ligne: LigneGare; enseigne: string; rayon: number; lieu: string; fermer: () => void; voirStation: (s: StationCarte) => void; preparer?: (f: 'STATION' | 'DRIVERS') => void }) {
  return <><Tete sur={`Gare de louages · ${gare.milieu === 'RURAL' ? 'rurale' : 'urbaine'}`} titre={gare.nom} fermer={fermer} />
    <div className={styles.corps}><p>{lieu}</p>
      <p className={styles.nombre}><i style={{ background: COULEUR_LECTURE[lecture], borderRadius: 3 }} />{LECTURES(enseigne)[lecture].libelle}</p><p className={styles.aide}>{LECTURES(enseigne)[lecture].aide}</p>
      {gare.position !== 'RECUE' && <p className={styles.alerte}>{POSITIONS[gare.position]}.{gare.note && ` ${gare.note}`}</p>}
      {lecture !== 'NON_MESUREE' && <><h3>Stations à moins de {distance(RAYON_FICHE_KM)}</h3>
        {voisines.length ? <ul className={styles.liste}>{voisines.slice(0, 12).map(({ station: s, km }) => <li key={s.id}><button type="button" onClick={() => voirStation(s)}><i style={{ background: s.brandColor }} /><span>{s.name}<small>{s.brandName}</small></span><b>{distance(km)}</b></button></li>)}</ul> : <p className={styles.aide}>Aucune.</p>}
        {voisines.length > 12 && <p className={styles.aide}>Les 12 plus proches sur {voisines.length}.</p>}
        {mienne && mienne.km > RAYON_FICHE_KM && <p>{enseigne} la plus proche : {mienne.station.name}, à {distance(mienne.km)}.</p>}
        {preparer && <><h3>Enquête terrain</h3><p className={styles.aide}>Prépare une mission sur les stations à moins de {distance(rayon)}. Rien n’est lancé sans votre accord.</p>
          <div className={styles.actions}><Button size="sm" variant="outline" onClick={() => preparer('DRIVERS')}><ClipboardList aria-hidden />Habitudes des chauffeurs</Button><Button size="sm" variant="outline" onClick={() => preparer('STATION')}><ClipboardList aria-hidden />Comptage en station</Button></div></>}</>}
      <p className={styles.aide}>Position reçue le {gare.recueLe.split('-').reverse().join('/')}.</p>
    </div></>
}
function FicheStation({ station: s, gouvernorat, lire, fermer }: { station: StationCarte; gouvernorat: string; lire: boolean; fermer: () => void }) {
  return <><Tete sur={`${s.brandName} · ${gouvernorat}`} titre={s.name} fermer={fermer} />
    <div className={styles.corps}>{s.aRelever && <p className={styles.alerte}>Position à relever : station non mesurée.</p>}<StationSurveyObservations key={s.id} stationId={s.id} canRead={lire} /></div></>
}
