'use client'


import { useEffect, useMemo, useState, Fragment, type FormEvent } from 'react'
import dynamic from 'next/dynamic'
import { Play, Bus, Map, List, BarChart3, ArrowUpRight, ArrowDownLeft, Fuel, SlidersHorizontal, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, RotateCcw, Download, GitCompareArrows, Pencil, ChevronDown, ChevronRight, Info } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ModuleTabs } from '@/components/shell/module-tabs'
import { useNetworkFullscreen } from '@/components/stations/network-fullscreen'
import { useAppStore } from '@/store/app-store'
import { useNomLieu } from '@/components/territoire/lieux'
import { codeGouvernorat } from '@/lib/territoire/gouvernorats'
import { allows } from '@/lib/tenant/matrix-policy'
import {type BasemapId, type AdministrativeLevel } from '@/lib/map-basemaps'
import { demoLouageLines, LOUAGE_CATEGORIES, lineMetrics, lineName, hourlyShare, type LouageLine } from '@/lib/louages'
import type { AdministrativeBoundaries } from '@/lib/administrative-contract'
import { LouageStationsReview } from './louage-stations-review'
import { LOUAGE_WAVE } from '@/lib/louage-delivery'
import { LOUAGE_STATION_CATALOG, LOUAGE_MAP_STATIONS, groupLouageStations } from '@/lib/louage-reference'
import { LineTerritories } from './line-territories'
import { ImportedRouteDetails } from './imported-route-details'
import type { LouageMapViewport } from './louage-map'
import pilot from '@/data/louages/kairouan-sousse.json'
import { PROVIDED_ROUTE_COLOR } from '@/lib/louage-map-colors'
import { defaultNetworkState } from '@/lib/louage-network'
import { NetworkWorkspace } from './network-workspace'
import styles from './louages.module.css'

const LouageMap = dynamic(() => import('./louage-map'), { ssr: false, loading: () => <p className="p-6 text-sm" role="status">Chargement de la carte…</p> })
const LouageStatistics = dynamic(() => import('./louage-statistics').then(module => module.LouageStatistics), { ssr: false, loading: () => <p className="p-6 text-sm" role="status">Chargement des statistiques…</p> })
const number = (value: number, digits = 0) => value.toLocaleString('fr-TN', { maximumFractionDigits: digits })
const coincidentStations = groupLouageStations(LOUAGE_MAP_STATIONS).filter(group => group.stations.length > 1)
type Edit = { id: string; fleet: string; outward: string; inward: string; distanceKm: string; attachment: string }

export function LouagesWorkspace() {
  const session = useAppStore(state => state.session)
  const canEdit = session?.role === 'SUPER_ADMIN' || allows(session?.matrix, 'calculations', 'update')
  const canExport = session?.role === 'SUPER_ADMIN' || allows(session?.matrix, 'calculations', 'export')
  const [lines, setLines] = useState(demoLouageLines)
  const [tab, setActiveTab] = useState('map')
  const [playbackOpen, setPlaybackOpen] = useState(false)
  const [networkState, setNetworkState] = useState(defaultNetworkState)
  const changeTab = (value: string) => { setPlaybackOpen(false); setNetworkState(previous => ({ ...previous, running: false })); setActiveTab(value) }
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const lieu = useNomLieu()
  const [governorate, setGovernorate] = useState('all')
  const [period, setPeriod] = useState('normal')
  const [consumptionInput, setConsumptionInput] = useState('9.9')
  const [priceInput, setPriceInput] = useState('1.985')
  const [hour, setHour] = useState(8)
  const [collapsed, setCollapsed] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [selectionOnly, setSelectionOnly] = useState(false)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [edit, setEdit] = useState<Edit | null>(null)
  const [compare, setCompare] = useState(false)
  const [sort, setSort] = useState('name')
  const [basemap, setBasemap] = useState<BasemapId>('blackbaril')
  const [boundaries, setBoundaries] = useState<Exclude<AdministrativeLevel, 'off'>[]>(['district', 'governorate', 'delegation'])
  const [stationsVisible, setStationsVisible] = useState(true)
  const [importedVisible, setImportedVisible] = useState(true)
  const [importedSelected, setImportedSelected] = useState(false)
  const [importedExpanded, setImportedExpanded] = useState(false)
  const [importedFrame, setImportedFrame] = useState(0)
  const [mapViewport, setMapViewport] = useState<LouageMapViewport | null>(null)
  const [districts, setDistricts] = useState<Record<string, string>>({})
  const [districtError, setDistrictError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/geography/boundaries?level=district', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Districts indisponibles')
      const data = await response.json() as AdministrativeBoundaries
      if (!data.dataset) throw Error('Référentiel indisponible')
      return Object.fromEntries(data.collection.features.flatMap(feature => (feature.properties.governorates ?? []).map(name => [codeGouvernorat(name) ?? name, feature.properties.name])))
    }).then(data => { if (!controller.signal.aborted) setDistricts(data) }).catch(() => { if (!controller.signal.aborted) setDistrictError(true) })
    return () => controller.abort()
  }, [])
  const fullscreen = useNetworkFullscreen()
  const consumption = Number(consumptionInput), price = Number(priceInput)
  const validEnergy = consumptionInput.trim() !== '' && priceInput.trim() !== '' && Number.isFinite(consumption) && Number.isFinite(price) && consumption > 0 && consumption <= 50 && price > 0 && price <= 100
  const multiplier = period === 'eid' ? 3 : 1
  const metrics = (line: LouageLine) => lineMetrics(line, multiplier, validEnergy ? consumption : 0, validEnergy ? price : 0)
  const rows = useMemo(() => {
    const search = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    return lines.filter(line => (category === 'all' || line.category === category)
      && (governorate === 'all' || [line.origin.governorate, line.destination.governorate].includes(governorate))
      && `${lineName(line)} ${line.id}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(search))
      .sort((a, b) => sort === 'fleet' ? b.fleet - a.fleet : sort === 'trips' ? (b.outward + b.inward) * b.fleet - (a.outward + a.inward) * a.fleet : lineName(a).localeCompare(lineName(b), 'fr'))
  }, [lines, category, governorate, query, sort])
  const selectedRows = rows.filter(line => selected.includes(line.id))
  const mappedRows = useMemo(() => selectionOnly ? rows.filter(line => selected.includes(line.id)) : rows, [rows, selected, selectionOnly])
  const totals = rows.reduce((sum, line) => {
    const value = metrics(line)
    return { fleet: sum.fleet + line.fleet, outward: sum.outward + value.outward, inward: sum.inward + value.inward, litres: sum.litres + value.litres }
  }, { fleet: 0, outward: 0, inward: 0, litres: 0 })
  const focused = mappedRows.find(line => line.id === focusedId)
  const toggleSelection = (id: string) => setSelected(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id])
  const editLine = (line: LouageLine) => setEdit({ id: line.id, fleet: String(line.fleet), outward: String(line.outward), inward: String(line.inward), distanceKm: String(line.distanceKm), attachment: line.attachment })
  const saveEdit = (event: FormEvent) => {
    event.preventDefault()
    if (!edit || !canEdit) return
    const [fleet, outward, inward, distanceKm] = [edit.fleet, edit.outward, edit.inward, edit.distanceKm].map(Number)
    if ([edit.fleet, edit.outward, edit.inward, edit.distanceKm].some(value => !value.trim()) || !Number.isInteger(fleet) || fleet < 0 || fleet > 10000
      || !Number.isInteger(outward) || !Number.isInteger(inward) || outward < 0 || inward < 0 || outward > 24 || inward > 24 || !Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 2000) {
      toast.error('Vérifiez les effectifs, les trajets entiers et la distance positive.'); return
    }
    setLines(previous => previous.map(line => line.id === edit.id ? { ...line, fleet, outward, inward, distanceKm, attachment: edit.attachment } : line))
    setEdit(null)
    toast.success('Hypothèses de la maquette mises à jour', { description: 'Modifications temporaires, non enregistrées.' })
  }
  const showSelection = () => { setSelectionOnly(true); changeTab('map'); setFocusedId(null); setImportedSelected(false); setImportedFrame(0); setMapViewport(null) }
  const startPlayback = () => { setImportedVisible(true); setImportedSelected(false); setImportedFrame(0); setFocusedId(null); setPlaybackOpen(true) }
  const focusImport = () => { changeTab('map'); setImportedVisible(true); setImportedSelected(true); setFocusedId(null); setMapViewport(null); setImportedFrame(value => value + 1) }
  const exportCsv = () => {
    if (!canExport || !validEnergy) return
    const cell = (value: unknown) => `"${String(value).replaceAll('"', '""')}"`
    const output = [['Nature', 'Ligne', 'Bande', 'Véhicules', 'Allers par véhicule', 'Retours par véhicule', 'Coefficient période', 'Allers / jour', 'Retours / jour', 'Distance saisie km', 'L/100 km', 'Prix TND/L', 'Litres / jour', 'Coût TND / jour'],
      ...rows.map(line => { const value = metrics(line); return ['DÉMONSTRATION - NON OBSERVÉ', lineName(line), line.category, line.fleet, line.outward, line.inward, multiplier, value.outward, value.inward, line.distanceKm, consumption, price, value.litres.toFixed(2), value.cost.toFixed(2)] })]
    const url = URL.createObjectURL(new Blob(['\uFEFF' + output.map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'BLACK-BARIL-louages-DEMONSTRATION.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const litreLabel = (value: number) => validEnergy ? `${number(value)} L` : 'À renseigner'
  return <section className={`${styles.root} ${fullscreen.fullScreen ? styles.full : ''} ${fullscreen.fullScreen && (tab === 'map' || tab === 'network') ? styles.fullMap : ''}`} data-map-fullscreen={fullscreen.fullScreen && (tab === 'map' || tab === 'network')} aria-label="Simulateur de flux de louages">
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>INTELLIGENCE DES MOBILITÉS <span> / MAQUETTE</span></p><h1>Flux de louages <span>·</span> <small>Lire les corridors, comprendre le potentiel.</small></h1></div>
      <div className={styles.actions}>
        {tab !== 'network' && <Button variant="outline" size="sm" onClick={() => { setLines(demoLouageLines()); setPeriod('normal'); setSelected([]); setSelectionOnly(false); setConsumptionInput('9.9'); setPriceInput('1.985'); toast.info('Exemples réinitialisés') }} disabled={!canEdit}><RotateCcw className="size-4" />Réinitialiser</Button>}
        {tab !== 'network' && <Button variant="outline" size="sm" disabled={!canExport || !validEnergy || !rows.length} onClick={exportCsv}><Download className="size-4" />Exporter les lignes</Button>}
        <Button variant="outline" size="sm" onClick={fullscreen.toggle} aria-label={fullscreen.fullScreen ? 'Quitter le plein écran des louages' : 'Plein écran des louages'}>{fullscreen.fullScreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</Button>
      </div>
    </header>
    <div className={styles.fullMapActions}><Button variant="ghost" size="sm" onClick={fullscreen.toggle} aria-label="Quitter le plein écran des louages"><Minimize2 className="size-4" /></Button></div>
    <ModuleTabs value={tab} onChange={changeTab} items={[{ id: 'map', label: 'Carte des flux', icon: Map }, { id: 'table', label: 'Lignes & analyses', icon: List }, { id: 'statistics', label: 'Statistiques', icon: BarChart3 }, { id: 'network', label: 'Maillage réseau', icon: Bus }]} label="Vues du simulateur louages">
      {tab === 'network' ? <NetworkWorkspace key={`${session?.id}:${session?.matrix?.revision}`} demoLines={lines} state={networkState} setState={setNetworkState} ownBrand={session?.brandSlug ?? null} fullScreen={fullscreen.fullScreen} canEdit={canEdit} canExport={canExport}/> : <>
      <div className={styles.notice}><Info className="size-4 shrink-0" /><span><strong>Laboratoire de scénarios.</strong> {LOUAGE_MAP_STATIONS.length} gares affichables et un parcours Kairouan–Sousse déclaré réel par vos soins. Ses raccordements géométriques restent à finaliser. L’exploitation est illustrative ; aucun volume de trafic ou de vente n’est déduit du tracé fourni.</span></div>
      <div className={styles.kpis}>
        {[{ label: 'Véhicules sur les lignes', value: number(totals.fleet), icon: Bus, detail: `${rows.length} ligne(s) · effectif inchangé selon la période` },
          { label: 'Allers / jour', value: number(totals.outward), icon: ArrowUpRight, detail: 'Flotte × allers par véhicule × période' },
          { label: 'Retours / jour', value: number(totals.inward), icon: ArrowDownLeft, detail: 'Flotte × retours par véhicule × période' },
          { label: 'Consommation simulée / jour', value: litreLabel(totals.litres), icon: Fuel, detail: 'Consommation des trajets · hypothèse globale' }].map(item => <article key={item.label}><item.icon className="size-4" /><p>{item.label}</p><strong>{item.value}</strong><small>{item.detail}</small></article>)}
      </div>
      {totals.outward !== totals.inward && <p className={styles.balanceNote}>Allers ≠ retours : {number(Math.abs(totals.outward - totals.inward))} trajets d’écart sur les lignes affichées. Les retours hors période et les repositionnements restent à préciser ; cette maquette ne valide pas la faisabilité des rotations.</p>}
      <div className={styles.toolbar}>
        <Button variant="ghost" size="sm" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}Filtres & hypothèses</Button>
        <div className={styles.periods}>{[{ id: 'normal', label: 'Journée normale' }, { id: 'eid', label: 'Aïd · exemple ×3' }].map(item => <button key={item.id} type="button" aria-pressed={period === item.id} onClick={() => setPeriod(item.id)}>{item.label}</button>)}</div>
        <span className={styles.context}>{number(totals.outward + totals.inward)} trajets simples / jour</span>
      </div>
      <div className={styles.workspace}>
        {!collapsed && <aside className={styles.sidebar} aria-label="Filtres et hypothèses des louages">
          <div className={styles.sideTitle}><SlidersHorizontal className="size-4" />Explorer le réseau</div>
          {fullscreen.fullScreen && tab === 'map' && <label>Période simulée<select aria-label="Période simulée" value={period} onChange={event => setPeriod(event.target.value)}><option value="normal">Journée normale</option><option value="eid">Aïd · exemple ×3</option></select></label>}
          <label>Rechercher une ligne<input type="search" placeholder="Gare, ville, référence…" value={query} onChange={event => { setQuery(event.target.value); setSelectionOnly(false) }} /></label>
          <label>Catégorie<select value={category} onChange={event => { setCategory(event.target.value); setSelectionOnly(false) }}><option value="all">Toutes les bandes</option>{Object.entries(LOUAGE_CATEGORIES).map(([id, value]) => <option key={id} value={id}>{value.label} · {value.description}</option>)}</select></label>
          <label>Gouvernorat desservi<select value={governorate} onChange={event => { setGovernorate(event.target.value); setSelectionOnly(false) }}><option value="all">Tous les gouvernorats</option>{[...new Set(lines.flatMap(line => [line.origin.governorate, line.destination.governorate]))].map(name => ({ name, libelle: lieu.gouv(name) })).sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr')).map(g => <option key={g.name} value={g.name}>{g.libelle}</option>)}</select></label>
          <label>Tri<select value={sort} onChange={event => setSort(event.target.value)}><option value="name">Ligne · alphabétique</option><option value="fleet">Flotte · décroissant</option><option value="trips">Trajets · décroissant</option></select></label>
          <details open><summary>Hypothèses énergétiques</summary><label>Consommation · L / 100 km<input type="number" min="0.1" max="50" step="0.1" value={consumptionInput} onChange={event => setConsumptionInput(event.target.value)} aria-invalid={!validEnergy} /></label><label>Gasoil · TND / litre<input type="number" min="0.001" max="100" step="0.001" value={priceInput} onChange={event => setPriceInput(event.target.value)} /></label>
            <p>Valeurs illustratives, à dater et documenter. Le prix saisi n’est pas présenté comme le tarif en vigueur.</p>{!validEnergy && <p role="alert">Renseignez une consommation et un prix positifs valides pour afficher les bilans.</p>}</details>
          {tab === 'map' && <details open><summary>Lecture cartographique</summary>

            <fieldset className={styles.layerChecks}><legend>Parcours fourni · ligne test</legend><label><input type="checkbox" checked={importedVisible} onChange={event => { setImportedVisible(event.target.checked); if (!event.target.checked) { setImportedSelected(false); setPlaybackOpen(false) } }} /><i style={{ background: PROVIDED_ROUTE_COLOR }} />Kairouan–Sousse (GeoJSON)</label><p>Chemin réel déclaré · {pilot.inspection.features} tronçons · {pilot.inspection.components} ensembles géométriques disjoints. Ce calque est indépendant des filtres des lignes simulées.</p><Button variant="outline" size="sm" onClick={focusImport}>Cadrer le tracé fourni</Button><Button className="mt-2 w-full" variant="outline" size="sm" aria-pressed={playbackOpen} onClick={() => playbackOpen ? setPlaybackOpen(false) : startPlayback()}><Play className="size-3.5" />{playbackOpen ? 'Arrêter la simulation' : 'Animer Sousse–Kairouan'}</Button></fieldset>

            <fieldset className={styles.layerChecks}><legend>Gares de louages · livraison utilisateur</legend><label><input type="checkbox" checked={stationsVisible} onChange={event => setStationsVisible(event.target.checked)} /><i style={{ background: '#0c9380' }} />Gares affichables ({LOUAGE_MAP_STATIONS.length})</label><p>{LOUAGE_STATION_CATALOG.length} fiches conservées, dont {LOUAGE_STATION_CATALOG.length - LOUAGE_MAP_STATIONS.length} à vérifier hors carte. Révision reçue le {LOUAGE_WAVE.receivedOn.split('-').reverse().join('/')} · source OSM du {LOUAGE_WAVE.declaredSourceDate.split('-').reverse().join('/')}.</p><Button size="sm" variant="outline" onClick={() => changeTab('table')}>Voir le contrôle des gares</Button>{coincidentStations.map(group => <p key={group.key}><strong>À vérifier :</strong> {group.stations.map(station => station.name).join(', ')} ont les mêmes coordonnées. Leurs identités restent distinctes.</p>)}</fieldset>
            <label>Heure étudiée <strong>{String(hour).padStart(2, '0')}:00 – {String((hour + 1) % 24).padStart(2, '0')}:00</strong><input type="range" min="0" max="23" value={hour} onChange={event => setHour(Number(event.target.value))} /></label><p>Profil horaire illustratif normalisé sur 24 h. Pour les liaisons simulées, l’épaisseur représente les passages estimés dans cette tranche ; les indicateurs du haut restent journaliers. Le tracé fourni conserve une épaisseur fixe, sans volume supposé.</p>
          </details>}
          <div className={styles.sideNote}><strong>Gare ≠ station-service</strong><p>Le rattachement administratif concerne la gare de louages. Les achats de carburant et les stations réellement fréquentées seront documentés séparément.</p></div>
          {districtError && <p role="status">Districts indisponibles : aucun rattachement n’est supposé. Vous pouvez rouvrir le module pour réessayer.</p>}
        </aside>}
        <div className={styles.body}>
          {tab === 'map' ? <div className={styles.map}><div className={styles.mapCanvas} role="region" aria-label="Surface cartographique des louages">
            <LouageMap onBasemap={setBasemap} onBoundaries={setBoundaries} lines={mappedRows} focusedId={focusedId} onSelect={id => { setFocusedId(id); setImportedSelected(false) }} basemap={basemap} boundaries={boundaries} hour={hour} multiplier={multiplier} stationsVisible={stationsVisible}
              importedVisible={importedVisible} importedSelected={importedSelected} importedFrame={importedFrame} onImportedSelect={() => { setImportedSelected(true); setFocusedId(null) }}
              filtersOpen={!collapsed} onToggleFilters={() => setCollapsed(value => !value)} fullScreen={fullscreen.fullScreen} onToggleFullscreen={fullscreen.toggle} viewport={mapViewport} onViewport={setMapViewport} playbackOpen={playbackOpen} onClosePlayback={() => setPlaybackOpen(false)} />
            {selectionOnly && <button type="button" className={styles.mapReset} onClick={() => setSelectionOnly(false)}>Sélection affichée · rétablir les lignes filtrées</button>}
            {!mappedRows.length && !importedVisible && !stationsVisible && <div className={styles.mapEmpty}>Aucun objet dans cette sélection. Modifiez les filtres ou réactivez un calque.</div>}
            <div className={styles.legend}><span><i style={{ background: PROVIDED_ROUTE_COLOR }} />Parcours réel déclaré · raccordements à finaliser</span>{Object.entries(LOUAGE_CATEGORIES).map(([id, value]) => <span key={id}><i style={{ background: value.color }} />{value.label}</span>)}<span style={{ color: '#0c9380' }}>● Gares fournies</span><span style={{ color: '#b87b0c' }}>● Positions à vérifier</span><span>● Gares indicatives</span><em>Pointillés : liaisons O–D schématiques</em></div>
          </div>{((importedSelected && importedVisible) || focused) && <aside className={styles.detailsPanel} aria-label="Fiche du trajet sélectionné">
            <header className={styles.detailsHeader}><div><span>{importedSelected && importedVisible ? 'PARCOURS FOURNI' : focused ? LOUAGE_CATEGORIES[focused.category].label : ''}</span><h2>{importedSelected && importedVisible ? pilot.name : focused ? lineName(focused) : ''}</h2></div><button type="button" aria-label={importedSelected && importedVisible ? 'Fermer la fiche du tracé fourni' : 'Fermer la fiche de ligne'} onClick={() => { setImportedSelected(false); setFocusedId(null) }}>×</button></header>
            <div className={styles.detailsContent}>{importedSelected && importedVisible ? <><Button size="sm" variant="outline" onClick={() => { setImportedExpanded(true); changeTab('table') }}>Lire la fiche dans le tableau</Button><ImportedRouteDetails districts={districts} /></> : focused ? <><p>{focused.fleet} véhicules · {metrics(focused).trips} trajets simples / jour</p><p>≈ {number(metrics(focused).trips * hourlyShare(hour), 1)} passages sur la tranche horaire · profil illustratif</p><p>{litreLabel(metrics(focused).litres)} consommés / jour · aucune attribution à une station</p><Button size="sm" variant="outline" onClick={() => { changeTab('table'); setExpanded(focused.id) }}>Examiner la ligne</Button><LineTerritories line={focused} districts={districts} /></> : null}</div>
          </aside>}</div> : tab === 'statistics' ? <LouageStatistics lines={rows} multiplier={multiplier} consumption={consumption} price={price} validEnergy={validEnergy} districts={districts} /> : <>
            <div className={styles.tableActions}><span>{rows.length} ligne(s) · {selectedRows.length} sélectionnée(s)</span><div><Button size="sm" variant="outline" disabled={selectedRows.length < 2 || !validEnergy} onClick={() => setCompare(true)}><GitCompareArrows className="size-4" />Comparer</Button><Button size="sm" variant="outline" disabled={!selectedRows.length} onClick={showSelection}><Map className="size-4" />Voir sur la carte</Button></div></div>
            <div className={styles.tableScroll}><table><caption className="sr-only">Lignes de louages de démonstration ; trajets par véhicule et par jour</caption><thead><tr><th><input type="checkbox" aria-label="Sélectionner les lignes filtrées" checked={rows.length > 0 && selectedRows.length === rows.length} onChange={event => setSelected(event.target.checked ? rows.map(line => line.id) : [])} /></th><th>Ligne / gares</th><th>Bande</th><th>Flotte</th><th>Par véhicule / jour</th><th>Trajets / jour</th><th>Distance saisie</th><th>Consommation / jour</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {rows.map(line => { const value = metrics(line); return <Fragment key={line.id}><tr>
                <td><input type="checkbox" aria-label={`Sélectionner ${lineName(line)}`} checked={selected.includes(line.id)} onChange={() => toggleSelection(line.id)} /></td>
                <td><button type="button" className={styles.lineButton} aria-expanded={expanded === line.id} onClick={() => setExpanded(expanded === line.id ? null : line.id)}>{expanded === line.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span><strong>{lineName(line)}</strong><small>{line.id} · rattachement : {line.attachment}</small></span></button></td>
                <td><span className={styles.band} style={{ color: LOUAGE_CATEGORIES[line.category].color }}>{LOUAGE_CATEGORIES[line.category].label}</span></td><td><strong>{line.fleet}</strong> véh.</td><td>{line.outward * multiplier} allers<br />{line.inward * multiplier} retours</td><td><strong>{number(value.trips)}</strong><small>{number(value.outward)} A · {number(value.inward)} R</small></td><td>{line.distanceKm} km<small>par trajet · hypothèse</small></td><td><strong>{litreLabel(value.litres)}</strong><small>{validEnergy ? `${number(value.cost)} TND` : 'Hypothèses à compléter'}</small></td><td><Button size="icon" variant="ghost" disabled={!canEdit} aria-label={`Modifier ${lineName(line)}`} onClick={() => editLine(line)}><Pencil className="size-4" /></Button></td>
              </tr>{expanded === line.id && <tr className={styles.nested}><td colSpan={9}><div><article><h3>Lecture opérationnelle</h3><p>{line.note}</p><p>Gare de rattachement : <strong>{line.attachment}</strong>. Les effectifs par gare restent à documenter.</p>{value.imbalance !== 0 && <p className={styles.warning}>Allers et retours déséquilibrés : solde de {number(Math.abs(value.imbalance))} véhicules vers {value.imbalance > 0 ? line.destination.name : line.origin.name} sur la journée. Retours hors période ou repositionnements à préciser.</p>}</article><article><h3>Bilan du scénario</h3><p>{number(value.km)} véhicules-km / jour × {validEnergy ? consumption : '—'} L/100 km = <strong>{litreLabel(value.litres)}</strong></p><p>Distance saisie, sans routage. Faisabilité des rotations non vérifiée.</p><p>Stations-service fréquentées et volumes achetés : <strong>non renseignés</strong>.</p><Button size="sm" variant="outline" onClick={() => { setSelected([line.id]); setSelectionOnly(true); setFocusedId(line.id); setImportedSelected(false); setImportedFrame(0); setMapViewport(null); changeTab('map') }}>Localiser la liaison</Button></article></div><LineTerritories line={line} districts={districts} /></td></tr>}</Fragment> })}
              {!rows.length && <tr><td colSpan={9}>Aucune ligne. Essayez une autre recherche ou catégorie.</td></tr>}
            </tbody></table></div>
            <section className={styles.importSection} aria-label="Tracé fourni Kairouan–Sousse"><header><div><h2>Tracé fourni · Kairouan–Sousse</h2><p>{pilot.sourceFile} · reçu le {pilot.receivedOn.split('-').reverse().join('/')} · hors des simulations d’exploitation</p></div><Button variant="outline" size="sm" onClick={focusImport}>Voir le tracé fourni sur la carte</Button></header>
              <div className={styles.tableScroll}><table><thead><tr><th>Liaison déclarée</th><th>Géométries reçues</th><th>Continuité</th><th>Exploitation</th><th>État</th></tr></thead><tbody><tr><td><button type="button" className={styles.lineButton} aria-expanded={importedExpanded} onClick={() => setImportedExpanded(value => !value)}>{importedExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span><strong>{pilot.name}</strong><small>{pilot.id}</small></span></button></td><td>{pilot.inspection.features} tronçons<small>≈ {number(pilot.inspection.geometryKm, 1)} km cumulés · pas une distance de trajet recalculée</small></td><td>{pilot.inspection.components} ensembles disjoints</td><td>Flotte / fréquences non renseignées</td><td>Parcours réel déclaré · raccordements à finaliser</td></tr>{importedExpanded && <tr className={styles.nested}><td colSpan={5}><article><ImportedRouteDetails districts={districts} /></article></td></tr>}</tbody></table></div>
            </section>
            <LouageStationsReview />
          </>}
        </div>
      </div>
      </>}
    </ModuleTabs>
    <Sheet open={edit !== null} onOpenChange={open => { if (!open) setEdit(null) }}><SheetContent className="overflow-y-auto sm:max-w-lg"><SheetHeader><SheetTitle>Hypothèses de la ligne</SheetTitle><SheetDescription>Maquette uniquement. Les nombres d’allers et de retours concernent chaque véhicule, sur une journée normale ; le scénario Aïd applique ensuite ×3.</SheetDescription></SheetHeader>{edit && <form onSubmit={saveEdit} className={styles.editForm}>
      <p>{lineName(lines.find(line => line.id === edit.id)!)}</p>
      <p className="text-xs text-muted-foreground">Convention de cette maquette : aller = origine → destination, retour = destination → origine, indépendamment de la gare de rattachement.</p>
      {([{ key: 'fleet', label: 'Nombre de véhicules sur la ligne', max: 10000, step: 1, min: 0 }, { key: 'outward', label: 'Allers par véhicule / jour normal', max: 24, step: 1, min: 0 }, { key: 'inward', label: 'Retours par véhicule / jour normal', max: 24, step: 1, min: 0 }, { key: 'distanceKm', label: 'Distance par trajet · km (hypothèse)', max: 2000, step: .1, min: .1 }] as const).map(field => <label key={field.key}>{field.label}<input required type="number" min={field.min} max={field.max} step={field.step} value={edit[field.key]} onChange={event => setEdit({ ...edit, [field.key]: event.target.value })} /></label>)}
      <label>Gare de rattachement de cet effectif<select value={edit.attachment} onChange={event => setEdit({ ...edit, attachment: event.target.value })}><option>À documenter</option><option>{lines.find(line => line.id === edit.id)!.origin.name}</option><option>{lines.find(line => line.id === edit.id)!.destination.name}</option></select></label>
      <p className="text-xs text-muted-foreground">Cet effectif est rattaché en bloc à la gare choisie. La ventilation entre plusieurs gares sera traitée avec les données réelles.</p>
      <Button type="submit" disabled={!canEdit}>Appliquer à la maquette</Button>
    </form>}</SheetContent></Sheet>
    <Dialog open={compare} onOpenChange={setCompare}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>Comparer les lignes sélectionnées</DialogTitle><DialogDescription>{period === 'eid' ? 'Aïd ×3' : 'Journée normale'} · mêmes hypothèses énergétiques · données de démonstration.</DialogDescription></DialogHeader><div className={styles.compare}>{selectedRows.map(line => { const value = metrics(line); return <article key={line.id}><span style={{ color: LOUAGE_CATEGORIES[line.category].color }}>{LOUAGE_CATEGORIES[line.category].label}</span><h3>{lineName(line)}</h3><dl><dt>Véhicules</dt><dd>{line.fleet}</dd><dt>Allers / retours par jour</dt><dd>{number(value.outward)} / {number(value.inward)}</dd><dt>Trajets simples / jour</dt><dd>{number(value.trips)}</dd><dt>Véhicules-km / jour</dt><dd>{number(value.km)}</dd><dt>Consommation simulée</dt><dd>{litreLabel(value.litres)}</dd><dt>Coût carburant simulé</dt><dd>{validEnergy ? `${number(value.cost)} TND` : 'À renseigner'}</dd></dl></article> })}</div></DialogContent></Dialog>
  </section>
}
