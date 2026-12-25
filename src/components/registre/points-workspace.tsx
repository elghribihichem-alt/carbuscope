'use client'

import { useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Crosshair, Download, Plus } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { telechargerCsv } from '@/lib/csv'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { dernierPassage, direEtat, direServices, direType, etatDe, ORDRE_ETATS, ORDRE_SERVICES, ORIGINES, pointsCsv, REGISTRES, SERVICES, servicesDe, stationsProches, trierReleves, typesDe, type EspacePoints, type Etat, type Service, type TypePoint } from '@/lib/registre-terrain'
import { distance, type Point } from '@/lib/stations-carte'
import { AjoutPoints } from './ajout-points'
import { COULEUR_HUB, COULEURS, envoyer, FORMES, jourDit } from './outils'
import { PointFiche } from './point-fiche'

const PointsMap = dynamic(() => import('./points-map'), { ssr: false, loading: () => <p className={styles.vide}>Chargement de la carte…</p> })
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Carte et liste d'un registre. Le même écran sert à l'enseigne (`socle` faux) et à la console, pour le socle commun. */
export function PointsWorkspace({ espace, url, socle = false, depart = '', recharger }: { espace: EspacePoints; url: string; socle?: boolean; depart?: Etat | ''; recharger: () => Promise<void> }) {
  const { nom } = useLieux(), { droits, registre } = espace, { titre, un, des, fichier, services: avecServices } = REGISTRES[registre], couleurs = COULEURS[registre]
  const [etat, setEtat] = useState<Etat | ''>(depart), [type, setType] = useState<TypePoint | ''>(''), [service, setService] = useState<Service | ''>(''), [gouvernorat, setGouvernorat] = useState(''), [recherche, setRecherche] = useState('')
  const [fond, setFond] = useState<BasemapId>('blackbaril'), [voirStations, setVoirStations] = useState(true), [cadrage, setCadrage] = useState(0)
  const [ouvert, setOuvert] = useState<string | null>(null), [ajout, setAjout] = useState(false), [placement, setPlacement] = useState(false), [brouillon, setBrouillon] = useState<Point | null>(null), [message, setMessage] = useState('')
  const receveur = useRef<((p: Point) => void) | null>(null)
  const gouvernorats = useMemo(() => [...new Set(espace.points.map(p => p.gouvernorat))].map(code => ({ code, nom: nom(code) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [espace, nom])
  const horsEtat = useMemo(() => espace.points.filter(p => (!gouvernorat || p.gouvernorat === gouvernorat) && (!type || p.type === type) && (!service || servicesDe(p).includes(service)) && (!recherche.trim() || cle(`${p.code} ${p.repere} ${p.reseau} ${p.acces} ${nom(p.delegation)}`).includes(cle(recherche.trim())))), [espace, gouvernorat, type, service, recherche, nom])
  const points = useMemo(() => horsEtat.filter(p => !etat || etatDe(p) === etat), [horsEtat, etat]), compte = (e: Etat) => horsEtat.filter(p => etatDe(p) === e).length
  const point = espace.points.find(p => p.id === ouvert), lieu = (p: { gouvernorat: string; delegation: string }) => [nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', ')
  const recadrer = () => { setOuvert(null); setCadrage(c => c + 1) }
  const choisir = (id: string) => { setMessage(''); if (!ajout) setOuvert(id) }
  const fermerAjout = () => { setAjout(false); setPlacement(false); setBrouillon(null); receveur.current = null }

  return <div className={styles.page}>
    {message && <p role="status" className={styles.message}>{message}</p>}
    <div className={styles.filtres} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => { setGouvernorat(e.target.value); recadrer() }}><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>État<select value={etat} onChange={e => { setEtat(e.target.value as Etat | ''); recadrer() }}><option value="">Tous ({horsEtat.length})</option>{ORDRE_ETATS.map(k => <option key={k} value={k}>{direEtat(registre, k).libelle} ({compte(k)})</option>)}</select></label>
      <label>Type<select value={type} onChange={e => { setType(e.target.value as typeof type); recadrer() }}><option value="">Tous les types</option>{typesDe(registre, socle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {avecServices && <label>Service<select value={service} onChange={e => { setService(e.target.value as typeof service); recadrer() }}><option value="">Tous les services</option>{ORDRE_SERVICES.map(s => <option key={s} value={s}>{SERVICES[s]}</option>)}</select></label>}
      <label>Recherche<input value={recherche} placeholder="Repère, code, délégation" onChange={e => setRecherche(e.target.value)} /></label>
    </div>
    <section className={styles.zone} aria-label={`Carte : ${titre}`}>
      <div className={styles.barre}>
        <div className={styles.couches}>{droits.creer && <Button size="sm" onClick={() => { setMessage(''); setOuvert(null); setAjout(true) }}><Plus aria-hidden />Ajouter des {des}</Button>}
          <label><input type="checkbox" checked={voirStations} onChange={e => setVoirStations(e.target.checked)} />Stations</label></div>
        <div className={styles.couches}><label>Fond de carte<select value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.label}</option>)}</select></label>
          {droits.exporter && <Button size="sm" variant="outline" disabled={!points.length} onClick={() => telechargerCsv(pointsCsv(registre, points, espace.stations, c => nom(c) || c), `black-baril-${fichier}.csv`)}><Download aria-hidden />Exporter (CSV)</Button>}
          <Button size="sm" variant="outline" onClick={recadrer}><Crosshair aria-hidden />Cadrer</Button></div>
      </div>
      <div className={styles.grille}>
        <div className={styles.carte} data-placement={placement || undefined}>
          <PointsMap registre={registre} fond={fond} points={points} stations={voirStations ? espace.stations : []} ouvert={ouvert} cible={Boolean(gouvernorat || etat || type || service)} cadrage={cadrage} brouillon={brouillon} placement={placement} onPoint={choisir} onPlacer={p => { setBrouillon(p); receveur.current?.(p) }} />
          {placement && <p className={styles.consigne}>Cliquez à l’endroit exact.</p>}
          <div className={styles.legende} aria-label="Légende"><strong>{titre}</strong>{ORDRE_ETATS.map(k => <span key={k}><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden><path d={FORMES[registre]} fill={k === 'VU' ? couleurs.VU : '#fff'} stroke={couleurs[k]} strokeWidth="3" strokeLinejoin="round" strokeDasharray={k === 'DISPARU' ? '4 3' : undefined} /></svg>{direEtat(registre, k).libelle}</span>)}{registre === 'GARAGE' && !socle && <span><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden><path d={FORMES.GARAGE} fill={COULEUR_HUB} /></svg>Vos hubs</span>}</div>
        </div>
        <aside className={styles.cote} aria-label="Fiche">
          {ajout ? <AjoutPoints registre={registre} points={espace.points} socle={socle} enseigne={espace.enseigne} placement={placement} onPlacement={setPlacement} recevoir={f => { receveur.current = f }} onFermer={fermerAjout}
              onEnregistrer={async nouveaux => { await envoyer(url, 'POST', { points: nouveaux }); fermerAjout(); await recharger(); setCadrage(c => c + 1); setMessage(`${nouveaux.length} ${nouveaux.length > 1 ? des : un} enregistré${nouveaux.length > 1 ? 's' : ''}.`) }} />
            : point ? <PointFiche key={`${point.id}:${point.version}`} registre={registre} point={point} socle={socle} droits={droits} stations={espace.stations} lieu={lieu(point)} fermer={() => setOuvert(null)}
                agir={async (operation, dit) => { const id = await envoyer(url, 'PATCH', { id: point.id, version: point.version, operation }); await recharger(); setOuvert(typeof id === 'string' ? id : null); setMessage(dit) }}
                supprimer={async () => { await envoyer(`${url}?id=${encodeURIComponent(point.id)}&version=${point.version}`, 'DELETE'); setOuvert(null); await recharger(); setMessage(`${point.code} supprimé.`) }} />
              : <><header className={styles.fiche}><div><p>{socle ? 'Socle commun' : `Socle commun et ${des} de votre enseigne`}</p><h2>{gouvernorat ? nom(gouvernorat) : 'Vue d’ensemble'}</h2></div></header>
                <dl className={styles.chiffres}>{ORDRE_ETATS.map(k => <div key={k} title={direEtat(registre, k).aide}><dt>{direEtat(registre, k).libelle}</dt><dd>{compte(k)}</dd></div>)}</dl>
                <div className={styles.corps}><p>{espace.points.length ? `Choisissez un ${un} sur la carte ou dans la liste.` : `Aucun ${un} pour l’instant. Commencez par ceux que vous connaissez.`}</p>
                  <p className={styles.aide}>Une fiche trouvée en ligne dit où aller voir. Il ne compte dans les calculs qu’une fois vu sur place.</p>
                  {registre === 'GARAGE' && !socle && <p className={styles.aide}>Votre enseigne a déjà un hub ? Ajoutez-le ici, avec le type « Hub de votre enseigne ». Il reste chez vous.</p>}
                  {socle && !droits.creer && <p className={styles.alerte}>Consultation seule : activez la double authentification (2FA) de votre compte pour ajouter des {des}.</p>}</div></>}
        </aside>
      </div>
    </section>
    <section aria-labelledby="points-liste"><h2 id="points-liste" className={styles.titre}>Liste des {des}</h2>
      {points.length ? <div className={styles.tableau}><table><thead><tr>{[un === 'point' ? 'Point' : 'Garage', 'Type', ...(avecServices ? ['Services'] : []), 'État', 'Lieu', 'Dernier constat', 'Station la plus proche', ...(socle ? [] : ['Origine'])].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{points.map(p => { const e = etatDe(p), r = dernierPassage(p) ?? trierReleves(p.releves)[0], [s] = stationsProches(p.point, espace.stations, 1); return <tr key={p.id} data-actif={ouvert === p.id || undefined}>
          <td><button type="button" className={styles.lien} onClick={() => choisir(p.id)}>{p.repere}</button><br /><small className={styles.aide}>{[p.code, p.reseau].filter(Boolean).join(' · ')}</small></td><td>{direType(registre, p.type)}</td>{avecServices && <td>{direServices(servicesDe(p)) || '—'}</td>}
          <td className={styles.nombre} title={direEtat(registre, e).aide}><i style={{ background: e === 'VU' ? couleurs.VU : 'transparent', border: `2px solid ${couleurs[e]}` }} />{direEtat(registre, e).libelle}</td>
          <td>{lieu(p)}</td><td>{jourDit(r.le)}</td><td>{s ? `${s.station.brandName} · ${distance(s.km)}` : '—'}</td>{!socle && <td>{ORIGINES[p.origine]}</td>}</tr> })}</tbody></table></div>
        : <p className={styles.vide}>Aucun {un} dans cette sélection.</p>}
    </section>
  </div>
}
