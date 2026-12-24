'use client'


import { Fragment, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowDownUp, ChevronDown, ChevronRight, Map, PanelLeftClose, PanelLeftOpen, Search, Table2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ImplantationData } from '@/components/implantation/implantation-shared'
import type { AdministrativeBoundaries } from '@/lib/administrative-contract'
import {type AdministrativeLevel, type BasemapId } from '@/lib/map-basemaps'
import { EMPTY_TERRITORY_FILTERS, filterTerritories, statusMatches, territoryRows, type TerritoryDistrict, type TerritoryFilters, type TerritoryRow } from '@/lib/radar-territories'
import type { RadarViewport } from './radar-territory-map'
import styles from './radar.module.css'

const TerritoryMap = dynamic(() => import('./radar-territory-map'), { ssr: false, loading: () => <div className={styles.loading} role="status">Préparation de la carte…</div> })
const number = (value: number) => value.toLocaleString('fr-FR')
const dateLabel = (value: string) => /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split('-').reverse().join('/') : 'Date non renseignée'

function TerritoryDetails({ row, brandName, onMap }: { row: TerritoryRow; brandName: string; onMap?: () => void }) {
  const brands = [...new Set(row.stations.map(station => station.brandName || 'Enseigne non renseignée'))]
  const delegations = [...new Set(row.stations.map(station => station.delegation).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
  const sources = [...new Set(row.stations.map(station => station.source ? `${station.source.provider} · ${station.source.file} · livraison ${dateLabel(station.source.deliveryDate)}` : 'Source non renseignée'))]
  return <div className={styles.detailContent}>
    <p className={styles.detailEyebrow}>Lecture du référentiel · {row.district ?? 'District non renseigné'}</p>
    <div className={styles.detailMetrics}><div><strong>{row.own}</strong><span>{brandName}</span></div><div><strong>{row.others}</strong><span>Autres enseignes</span></div><div><strong>{row.unknown}</strong><span>États inconnus</span></div></div>
    <section><h3>Présence et couverture</h3><p>{row.stations.length ? `${number(row.stations.length)} stations recensées dans ce périmètre et pour le filtre d’état choisi. ${number(row.active)} actives renseignées.` : 'Aucune station recensée dans ce périmètre et pour le filtre d’état choisi. Cela ne prouve pas une absence de stations sur le terrain.'}</p>
      <p>{brands.length ? brands.join(' · ') : 'Aucune enseigne recensée.'}</p>
      <p>{delegations.length ? `${delegations.length} délégations renseignées : ${delegations.join(' · ')}` : 'Délégations non renseignées.'}</p></section>
    <section><h3>Qualité à examiner</h3><p>{row.located} points affichables · {row.stations.length - row.located} coordonnées hors de l’enveloppe d’affichage ou invalides.</p><p>{row.fieldVerified} fiches avec vérification terrain déclarée dans la source. Une position affichable reste à contrôler.</p></section>
    <section><h3>Sources et dates</h3>{sources.length ? <ul>{sources.map(source => <li key={source}>{source}</li>)}</ul> : <p>Aucune fiche dans la sélection.</p>}</section>
    <section className={styles.studyNote}><h3>Avant une décision d’implantation</h3><p>La couverture recensée est un constat documentaire. Trafic, demande locale, accessibilité, foncier et rentabilité doivent être documentés avant de qualifier une opportunité.</p></section>
    {onMap && <Button size="sm" variant="outline" onClick={onMap}><Map className="size-3.5" />Examiner sur la carte</Button>}
  </div>
}

export function RadarTerritories({ data, brandSlug }: { data: ImplantationData & { loadedAt: string; restricted?: boolean }; brandSlug: string }) {
  const [view, setView] = useState<'map' | 'table'>('map')
  const [filters, setFilters] = useState<TerritoryFilters>(EMPTY_TERRITORY_FILTERS)
  const [sidebar, setSidebar] = useState(true)
  const [basemap, setBasemap] = useState<BasemapId>('blackbaril')
  const [levels, setLevels] = useState<Exclude<AdministrativeLevel, 'off'>[]>(['governorate'])
  const [districts, setDistricts] = useState<TerritoryDistrict[]>([])
  const [districtFailure, setDistrictFailure] = useState(false)
  const [districtRevision, setDistrictRevision] = useState(0)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [frame, setFrame] = useState(0)
  const [viewport, setViewport] = useState<RadarViewport | null>(null)
  const [sort, setSort] = useState<{ key: 'name' | 'stations' | 'own' | 'others' | 'unknown'; descending: boolean }>({ key: 'name', descending: false })
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/geography/boundaries?level=district', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Districts indisponibles')
      const body: AdministrativeBoundaries = await response.json()
      if (!body.dataset) throw Error('Référentiel indisponible')
      return body.collection.features.map(feature => ({ name: feature.properties.name, governorates: feature.properties.governorates ?? [] }))
    }).then(value => { if (!controller.signal.aborted) { setDistricts(value); setDistrictFailure(false) } }).catch(() => { if (!controller.signal.aborted) setDistrictFailure(true) })
    return () => controller.abort()
  }, [districtRevision])
  const baseRows = useMemo(() => territoryRows(data.governorats, data.stations.filter(station => statusMatches(station, filters.status)), districts, brandSlug), [data, filters.status, districts, brandSlug])
  const rows = useMemo(() => filterTerritories(baseRows, filters).sort((a, b) => {
    const value = sort.key === 'name' ? a.name.localeCompare(b.name, 'fr') : sort.key === 'stations' ? a.stations.length - b.stations.length : a[sort.key] - b[sort.key]
    return (sort.descending ? -value : value) || a.name.localeCompare(b.name, 'fr')
  }), [baseRows, filters, sort])
  const selected = rows.find(row => row.key === selectedKey) ?? null
  const stations = useMemo(() => rows.flatMap(row => row.stations), [rows])
  const brandName = data.brands.find(brand => brand.slug === brandSlug)?.name ?? brandSlug
  const own = rows.reduce((total, row) => total + row.own, 0)
  const change = (key: keyof TerritoryFilters, value: string) => setFilters(previous => ({ ...previous, [key]: value, ...(key === 'district' ? { governorate: '' } : {}) }))
  const toggleSort = (key: typeof sort.key) => setSort(previous => ({ key, descending: previous.key === key ? !previous.descending : key !== 'name' }))
  const onMap = (row: TerritoryRow) => { setSelectedKey(row.key); setViewport(null); setFrame(value => value + 1); setView('map') }
  return <div className={styles.territories}>
    <div className={styles.summary} aria-label="Bilan du périmètre territorial">
      <article><span>Stations recensées</span><strong>{number(stations.length)}</strong></article>
      <article><span>{brandName} · mon enseigne</span><strong className={styles.ownNumber}>{number(own)}</strong></article>
      <article><span>Autres enseignes</span><strong>{number(stations.length - own)}</strong></article>
      <article><span>Territoires de la sélection</span><strong>{rows.length}</strong></article>
      <p>Couverture documentaire<br />Aucune demande commerciale déduite</p>
    </div>
    <div className={styles.viewbar}>
      <Button size="icon" variant="ghost" aria-label={sidebar ? 'Masquer les filtres territoriaux' : 'Afficher les filtres territoriaux'} aria-expanded={sidebar} onClick={() => setSidebar(value => !value)}>{sidebar ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}</Button>
      <div className={styles.viewSwitch} role="group" aria-label="Vue des territoires"><button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}><Map />Carte</button><button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 />Tableau</button></div>
      <span>Référentiel de votre espace · chargé le {dateLabel(data.loadedAt)}</span>
      <Button size="sm" variant="ghost" onClick={() => { setFilters(EMPTY_TERRITORY_FILTERS); setSelectedKey(null); setExpanded(null) }}>Réinitialiser les filtres</Button>
    </div>
    <div className={styles.workspace}>
      {sidebar && <aside className={styles.sidebar} aria-label="Filtres territoriaux">
        <div className={styles.sideHeading}><span>LECTURE DU TERRITOIRE</span><p>{rows.length} territoires · {number(stations.length)} stations</p></div>
        <label><span><Search className="size-3.5" />Rechercher un territoire</span><input value={filters.search} onChange={event => change('search', event.target.value)} placeholder="Gouvernorat ou district…" /></label>
        <details open><summary>Périmètre géographique</summary>
          <label>District<select aria-label="District" value={filters.district} disabled={!districts.length} onChange={event => change('district', event.target.value)}><option value="">Tous les districts</option>{districts.map(district => <option key={district.name}>{district.name}</option>)}</select></label>
          {districtFailure && <p role="alert">Districts indisponibles. <button type="button" onClick={() => setDistrictRevision(value => value + 1)}>Réessayer</button></p>}
          <label>Gouvernorat<select aria-label="Gouvernorat" value={filters.governorate} onChange={event => change('governorate', event.target.value)}><option value="">Tous les gouvernorats</option>{baseRows.filter(row => !filters.district || row.district === filters.district).map(row => <option key={row.key} value={row.key}>{row.name}</option>)}</select></label>
        </details>
        <details open><summary>Présence du réseau</summary>
          <label>Présence de mon enseigne<select aria-label="Présence de mon enseigne" value={filters.presence} onChange={event => change('presence', event.target.value)}><option value="">Tous les territoires</option><option value="own">Avec mon enseigne recensée</option><option value="absent">Sans mon enseigne recensée</option><option value="empty">Sans station recensée</option></select></label>
          <label>État des stations<select aria-label="État des stations" value={filters.status} onChange={event => change('status', event.target.value)}><option value="">Tous les états</option><option value="ACTIVE">Active renseignée</option><option value="RENOVATION">Rénovation renseignée</option><option value="PROJECT">Projet renseigné</option><option value="CLOSED">Fermée renseignée</option><option value="UNKNOWN">Non renseigné</option></select></label>
          <p>Les comptages et la présence utilisent le filtre d’état choisi.</p>
        </details>

        <p className={styles.sideNote}>Une zone sans station recensée reste à vérifier. Le référentiel est en cours d’enrichissement.{data.restricted && <> Votre Matrice limite les stations visibles : les comptages ne décrivent pas l’ensemble du marché.</>}</p>
      </aside>}
      <div className={styles.results}>
        {view === 'map' ? <div className={styles.mapLayout}>
          <div className={styles.mapCanvas} role="region" aria-label="Carte des territoires du Radar"><TerritoryMap onBasemap={setBasemap} onLevels={setLevels} rows={rows} selectedKey={selected?.key ?? null} onSelect={setSelectedKey} brandSlug={brandSlug} basemap={basemap} levels={levels} frame={frame} viewport={viewport} onViewport={setViewport} />
            <div className={styles.legend}><span><i style={{ background: '#108c98' }} />Mon enseigne · contour renforcé</span><span><i style={{ background: '#64748b' }} />Autres enseignes · couleur du réseau</span><span>Contours : sélection d’un gouvernorat</span></div>
            {!rows.length && <p className={styles.emptyMap} role="status">Aucun territoire ne correspond aux filtres.</p>}
          </div>
          {selected && <aside className={styles.detailPanel} aria-label="Fiche du territoire sélectionné"><header><div><span>GOUVERNORAT</span><h2>{selected.name}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche du territoire" onClick={() => setSelectedKey(null)}><X className="size-4" /></Button></header><TerritoryDetails row={selected} brandName={brandName} /></aside>}
        </div> : <div className={styles.tableScroll}><table aria-label="Couverture des territoires"><thead><tr>{([['name', 'Gouvernorat'], ['stations', 'Stations recensées'], ['own', brandName], ['others', 'Autres enseignes'], ['unknown', 'État inconnu']] as const).map(([key, title]) => <th key={key} scope="col" aria-sort={sort.key === key ? sort.descending ? 'descending' : 'ascending' : 'none'}><button type="button" onClick={() => toggleSort(key)}>{title}<ArrowDownUp className="size-3" /></button></th>)}<th scope="col">Lecture</th></tr></thead><tbody>
          {rows.map(row => <Fragment key={row.key}><tr><td><button type="button" className={styles.expandRow} aria-expanded={expanded === row.key} aria-controls={`radar-row-${row.key.replace(/\s/g, '-')}`} onClick={() => setExpanded(previous => previous === row.key ? null : row.key)}>{expanded === row.key ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span><strong>{row.name}</strong><small>{row.district ?? 'District non renseigné'}</small></span></button></td><td>{row.stations.length}</td><td className={styles.ownNumber}>{row.own}</td><td>{row.others}</td><td>{row.unknown}</td><td><span className={row.own ? styles.present : styles.absent}>{row.own ? 'Enseigne recensée' : 'Présence à examiner'}</span></td></tr>
            {expanded === row.key && <tr className={styles.nested} id={`radar-row-${row.key.replace(/\s/g, '-')}`}><td colSpan={6}><h2>{row.name} · fiche territoriale</h2><TerritoryDetails row={row} brandName={brandName} onMap={() => onMap(row)} /></td></tr>}</Fragment>)}
          {!rows.length && <tr><td colSpan={6} className={styles.empty}>Aucun territoire ne correspond aux filtres. Réinitialisez ou élargissez le périmètre.</td></tr>}
        </tbody></table></div>}
      </div>
    </div>
  </div>
}
