'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowRight, Crosshair, Download, X } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { telechargerCsv } from '@/lib/csv'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { distance, nombre } from '@/lib/stations-carte'
import { ELOIGNEMENTS_KM, filtrerZones, population, zonesCsv, type EspaceZones, type FiltresZones, type Voisine, type Zone } from '@/lib/zones-sans-station'
import { useAppStore } from '@/store/app-store'

const ZonesMap = dynamic(() => import('./zones-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const EMPECHEMENTS = {
  STATIONS: 'Le droit de consulter Mes stations est nécessaire pour savoir où il n’y a pas de station.',
  RESEAU_SEUL: 'Votre profil ne montre que le réseau de votre enseigne : une zone servie par un concurrent paraîtrait vide. Cet onglet demande la vue de tout le marché.',
}

export function ZonesWorkspace() {
  const [espace, setEspace] = useState<EspaceZones | null>(null), [erreur, setErreur] = useState(''), [essai, setEssai] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    fetch('/api/radar/zones', { cache: 'no-store', signal: c.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'Zones indisponibles.'); return d as EspaceZones })
      .then(setEspace).catch(e => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [essai])
  if (espace?.empechement) return <p className={styles.message}>{EMPECHEMENTS[espace.empechement]}</p>
  if (espace) return <Zones espace={espace} />
  return erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); setEssai(essai + 1) }}>Réessayer</Button></p> : <p role="status" className={styles.vide}>Chargement…</p>
}

function Zones({ espace }: { espace: EspaceZones }) {
  const { nom } = useLieux(), setNav = useAppStore(s => s.setNav), setTab = useAppStore(s => s.setTab)
  const [filtres, setFiltres] = useState<FiltresZones>({ gouvernorat: '', eloignement: 0, annonce: '' })
  const [montrerStations, setMontrer] = useState(true), [fond, setFond] = useState<BasemapId>('blackbaril'), [cadrage, setCadrage] = useState(0), [choix, setChoix] = useState<string | null>(null)
  const zones = useMemo(() => filtrerZones(espace.zones, filtres), [espace, filtres]), choisie = zones.find(z => z.code === choix)
  const gouvernorats = useMemo(() => [...new Set(espace.zones.map(z => z.gouvernorat))].map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const annoncees = zones.filter(z => z.annoncees.length).length
  const filtrer = (patch: Partial<FiltresZones>) => { setFiltres({ ...filtres, ...patch }); setChoix(null); setCadrage(cadrage + 1) }
  const voirTrous = () => { setNav('competition-governorate', filtres.gouvernorat); setNav('competition-view', 'trous'); setNav('espace', 'observatoire'); setTab('competition') }

  return <div className={styles.page}>
    <div className={styles.filtres}>
      <label>Gouvernorat<select value={filtres.gouvernorat} onChange={e => filtrer({ gouvernorat: e.target.value })}><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Station la plus proche<select value={filtres.eloignement} onChange={e => filtrer({ eloignement: Number(e.target.value) })}><option value={0}>À n’importe quelle distance</option>{ELOIGNEMENTS_KM.map(k => <option key={k} value={k}>À {k} km ou plus</option>)}</select></label>
      <label>Recensement<select value={filtres.annonce} onChange={e => filtrer({ annonce: e.target.value as FiltresZones['annonce'] })}><option value="">Toutes les zones</option><option value="AUCUNE">Aucune station annoncée</option><option value="ANNONCEE">Station annoncée, à relever</option></select></label>
    </div>
    <section className={styles.zone} aria-label="Carte des zones sans station">
      <div className={styles.barre}>
        <div className={styles.couches}><label><input type="checkbox" checked={montrerStations} onChange={e => setMontrer(e.target.checked)} />Stations</label></div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          <Button size="sm" variant="outline" onClick={() => { setChoix(null); setCadrage(cadrage + 1) }}><Crosshair aria-hidden />Cadrer</Button>
          {espace.exporter && <Button size="sm" variant="outline" disabled={!zones.length} onClick={() => telechargerCsv(zonesCsv(zones, espace.enseigne, code => nom(code) || code), 'black-baril-zones-sans-station.csv')}><Download aria-hidden />Exporter (CSV)</Button>}</div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte}>
          <ZonesMap fond={fond} zones={zones} stations={espace.stations} montrerStations={montrerStations} cible={Boolean(filtres.gouvernorat || filtres.eloignement || filtres.annonce)} choisie={choix} cadrage={cadrage} nom={nom} onZone={setChoix} />
          <div className={styles.legende} aria-label="Légende"><strong>Aucune station recensée</strong><span><i style={{ background: '#0f7d8c', opacity: .45, borderRadius: 3 }} />Aucune station annoncée</span><span><i style={{ border: '1.5px dashed #0f7d8c', borderRadius: 3 }} />Station annoncée, à relever</span></div>
        </div>
        <aside className={styles.cote} aria-label="Fiche">
          {choisie ? <FicheZone zone={choisie} enseigne={espace.enseigne} nom={nom} fermer={() => setChoix(null)} />
            : <><header className={styles.fiche}><div><p>Sans station recensée</p><h2>{filtres.gouvernorat ? nom(filtres.gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
              <dl className={styles.chiffres}><div><dt>Délégations</dt><dd>{zones.length}</dd></div><div><dt>Habitants (2024)</dt><dd>{nombre(population(zones))}</dd></div>
                <div><dt>Station annoncée</dt><dd>{annoncees}</dd></div><div><dt>Délégations en tout</dt><dd>{espace.delegations}</dd></div></dl>
              <div className={styles.corps}><p>Choisissez une zone sur la carte ou dans la liste.</p>
                <p className={styles.aide}>Aucune enseigne n’y a de station recensée. Le recensement continue{espace.aSituer ? ` : ${espace.aSituer} stations n’ont pas encore de délégation sûre` : ''}. Vérifiez sur place avant de conclure.</p>
                {espace.limite && <p className={styles.aide}>Votre accès est limité à un territoire : la station la plus proche peut se trouver au-delà.</p>}
                {espace.concurrence && <Button size="sm" variant="outline" className="h-auto max-w-full whitespace-normal py-2 text-left" onClick={voirTrous}>Délégations où seuls vos concurrents sont présents<ArrowRight aria-hidden /></Button>}</div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="zones-liste"><h2 id="zones-liste" className={styles.titre}>Liste des zones, de la plus peuplée à la moins peuplée</h2>
      {zones.length ? <div className={styles.tableau}><table><thead><tr>{['Délégation', 'Gouvernorat', 'Habitants (2024)', 'Station la plus proche', `${espace.enseigne} la plus proche`, 'Recensement'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{zones.map(z => <tr key={z.code} data-actif={choix === z.code || undefined}><td><button type="button" className={styles.lien} onClick={() => setChoix(z.code)}>{nom(z.code)}</button></td><td>{nom(z.gouvernorat)}</td>
          <td className={styles.nombre}>{z.population === null ? '—' : nombre(z.population)}</td><td>{dire(z.proche)}</td><td>{z.mienne ? `${z.mienne.station.name} · ${distance(z.mienne.km)}` : '—'}</td>
          <td>{z.annoncees.length ? `${[...new Set(z.annoncees)].join(', ')} annoncée, à relever` : z.fermees.length ? `Fermée : ${z.fermees.join(', ')}` : 'Aucune station annoncée'}</td></tr>)}</tbody></table></div>
        : <p className={styles.vide}>Aucune zone dans cette sélection.</p>}
      <p className={styles.aide}>Distances à vol d’oiseau, depuis le centre de la délégation.</p>
    </section>
  </div>
}
const dire = (v: Voisine | null) => v ? `${v.station.brandName} ${v.station.name} · ${distance(v.km)}` : '—'

function FicheZone({ zone: z, enseigne, nom, fermer }: { zone: Zone; enseigne: string; nom: (code: string) => string; fermer: () => void }) {
  return <><header className={styles.fiche}><div><p>{nom(z.gouvernorat)}</p><h2>{nom(z.code)}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>
    <dl className={styles.chiffres}><div><dt>Habitants (2024)</dt><dd>{z.population === null ? '—' : nombre(z.population)}</dd></div><div><dt>Station la plus proche</dt><dd>{z.proche ? distance(z.proche.km) : '—'}</dd></div></dl>
    <div className={styles.corps}><p>{z.fermees.length ? `Aucune station ouverte. ${z.fermees.length > 1 ? 'Stations fermées' : 'Station fermée'} : ${z.fermees.join(', ')}.` : 'Aucune station recensée, toutes enseignes confondues.'}</p>
      {z.annoncees.length > 0 && <p className={styles.alerte}>{z.annoncees.length > 1 ? `${z.annoncees.length} stations ${[...new Set(z.annoncees)].join(', ')} sont annoncées` : `Une station ${z.annoncees[0]} est annoncée`} ici, mais la position reste à relever.</p>}
      <h3>Autour</h3><p>La plus proche : {dire(z.proche)}</p>{z.mienne && !z.proche?.station.own && <p>{enseigne} la plus proche : {z.mienne.station.name} · {distance(z.mienne.km)}</p>}
      <p className={styles.aide}>À vol d’oiseau, depuis le centre de la délégation.</p></div></>
}
