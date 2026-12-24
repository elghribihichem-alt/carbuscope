'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { ArrowUpRight, ChartNoAxesColumnIncreasing, Crosshair, FileDown, Layers, List, Map as MapIcon, MapPin, Maximize, Minimize, Pencil, Plus, Route, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModuleHeader } from '@/components/shell/module-page'
import { ModuleTabs } from '@/components/shell/module-tabs'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import { DIRECTIONS, LEVELS, MEASURE_TYPES, PILOT_GOVERNORATE, ROAD_CLASSES, ZONE_TYPES, selectTraffic, trafficIndicators, trafficNumber,
  type TrafficEntry, type TrafficFilters, type TrafficLink, type TrafficPoint, type TrafficSegment, type TrafficSelection,
  type TrafficStation, type TrafficWorkspace, type TrafficZone } from '@/lib/road-traffic'
import { blankTrafficEntry, TrafficEditor } from './traffic-editor'
import type { Drawing, MapLayer, TrafficPick } from './traffic-map'
import { useNomLieu } from '@/components/territoire/lieux'
import styles from './traffic.module.css'

const TrafficMap = dynamic(() => import('./traffic-map'), { ssr: false, loading: () => <p className={styles.empty}>Chargement de la carte…</p> })
const tabs = [
  { id: 'map', label: 'Carte interactive', icon: MapIcon },
  { id: 'register', label: 'Référentiel', icon: List },
  { id: 'analysis', label: 'Statistiques & aide à la décision', icon: ChartNoAxesColumnIncreasing },
]
const defaults: TrafficFilters = { governorate: PILOT_GOVERNORATE, roadClass: '', segmentId: '', brand: '', query: '' }
const scopes = [
  { id: 'segment', label: 'Tronçons routiers' },
  { id: 'station', label: 'Stations-service' },
  { id: 'zone', label: 'Zones & cités' },
] as const
const layerLabels = { roads: 'Flux routiers', stations: 'Stations', zones: 'Zones' }
const drawLabels = { line: 'Cliquez sur la carte dans l’ordre du départ vers l’arrivée.', count: 'Cliquez pour placer le poste de comptage.', point: 'Cliquez pour placer le repère de la zone.', polygon: 'Cliquez pour ajouter les sommets du périmètre.' }
const fixedPosition = (point: TrafficPoint) => point[1].toFixed(5) + ', ' + point[0].toFixed(5)
const format = (value: number | null | undefined, suffix = '') => value == null ? '—' : trafficNumber(value) + suffix

async function fetchWorkspace(signal?: AbortSignal): Promise<TrafficWorkspace> {
  const response = await fetch('/api/traffic', { cache: 'no-store', signal })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Référentiel indisponible.')
  return data
}

export function RoadTrafficWorkspace() {
  const [workspace, setWorkspace] = useState<TrafficWorkspace | null>(null)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchWorkspace(controller.signal).then(setWorkspace).catch(error => { if (!controller.signal.aborted) setLoadError(error.message) })
    return () => controller.abort()
  }, [retry])
  if (!workspace) return <div className="bb-module-page"><ModuleHeader title="Trafic routier" icon={Route}/>
    {loadError ? <p role="alert" className={styles.notice}>{loadError} <Button variant="outline" size="sm" onClick={() => { setLoadError(''); setRetry(retry + 1) }}>Réessayer</Button></p>
      : <p role="status" className={styles.empty}>Chargement du référentiel…</p>}
  </div>
  return <TrafficContent workspace={workspace} reload={async () => setWorkspace(await fetchWorkspace())}/>
}

function TrafficContent({ workspace, reload }: { workspace: TrafficWorkspace; reload: () => Promise<void> }) {
  const lieu = useNomLieu()
  const [filters, setFilters] = useState<TrafficFilters>(() => workspace.governorates.includes(PILOT_GOVERNORATE) ? defaults : { ...defaults, governorate: workspace.governorates[0] ?? '' })
  const [tab, setTab] = useState('map')
  const mapSection = useRef<HTMLElement>(null)
  const [fullscreen, setFullscreen] = useState<'native' | 'expanded' | null>(null)
  const [register, setRegister] = useState<TrafficPick['kind']>('segment')
  const [picked, setPicked] = useState<TrafficPick | null>(null)
  const [focus, setFocus] = useState<TrafficPoint | null>(null)
  const [layers, setLayers] = useState<Record<MapLayer, boolean>>({ roads: true, stations: true, zones: true })
  const [basemap, setBasemap] = useState<BasemapId>('blackbaril')
  const [colorMode, setColorMode] = useState<'flow' | 'heavy'>('flow')
  const [frame, setFrame] = useState(0)
  const [editor, setEditor] = useState<TrafficEntry | null>(null)
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const [message, setMessage] = useState('')
  const [exportError, setExportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const selection = useMemo(() => selectTraffic(workspace, filters), [workspace, filters])
  const stats = useMemo(() => trafficIndicators(selection), [selection])
  const segment = selection.segments.find(row => picked?.kind === 'segment' && row.id === picked.id)
  const zone = selection.zones.find(row => picked?.kind === 'zone' && row.id === picked.id)
  const station = selection.stations.find(row => picked?.kind === 'station' && row.id === picked.id)
  const hasPick = Boolean(zone || segment || station)
  const brands = [...new Map(workspace.stations.map(row => [row.brandSlug ?? 'unknown', row.brandName])).entries()].sort((a,b) => a[1].localeCompare(b[1], 'fr'))
  const filteredRoads = workspace.segments.filter(row => (!filters.governorate || row.governorate === filters.governorate) && (!filters.roadClass || row.roadClass === filters.roadClass))

  useEffect(() => {
    const element = mapSection.current
    if (!element) return
    const syncFullscreen = () => {
      setFullscreen(mode => document.fullscreenElement === element ? 'native' : mode === 'native' ? null : mode)
    }
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
      if (document.fullscreenElement === element) void document.exitFullscreen().catch(() => {})
    }
  }, [tab])

  useEffect(() => {
    if (fullscreen !== 'expanded') return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [fullscreen])

  async function toggleFullscreen() {
    const element = mapSection.current
    if (!element) return
    if (fullscreen === 'expanded') {
      setFullscreen(null)
      return
    }
    if (document.fullscreenElement === element) {
      await document.exitFullscreen().catch(() => {})
      return
    }
    if (document.fullscreenEnabled && element.requestFullscreen) {
      try {
        await element.requestFullscreen()
        return
      } catch {
        // Some browsers and embedded views only support expanding within the page.
      }
    }
    setFullscreen('expanded')
  }

  function patchFilters(patch: Partial<TrafficFilters>) {
    setFilters(previous => ({ ...previous, ...(patch.governorate !== undefined || patch.roadClass !== undefined ? { segmentId: '' } : {}), ...patch }))
    setPicked(null)
    setFocus(null)
  }
  function locate(pick: TrafficPick, point?: TrafficPoint | null) {
    setPicked(pick)
    setFocus(point ? [...point] : null)
    setTab('map')
  }
  function closeEditor() { setEditor(null); setDrawing(null) }
  function openEditor(entry: TrafficEntry, point?: TrafficPoint | null) {
    setMessage('')
    setEditor(entry)
    setDrawing(entry.entry ? null : entry.kind === 'zone' ? 'point' : entry.kind === 'segment' ? 'line' : null)
    setFocus(point ? [...point] : null)
    setTab('map')
  }
  const newEntry = (kind: TrafficEntry['kind'], stationId?: string, segmentId?: string) => openEditor(blankTrafficEntry(kind, filters.governorate || workspace.governorates[0] || '', stationId, segmentId))
  function editEntry(entry: TrafficSegment | TrafficZone | TrafficLink) {
    const { id, version, shared, ...data } = entry
    if (shared) return
    if ('roadClass' in data) openEditor({ kind: 'segment', data, entry: { id, version } })
    else if ('zoneType' in data) openEditor({ kind: 'zone', data, entry: { id, version } }, data.point)
    else openEditor({ kind: 'link', data, entry: { id, version } })
  }
  function applyPoint(point: TrafficPoint) {
    if (!editor) return
    if (editor.kind === 'zone') {
      if (drawing === 'point') {
        setEditor({ ...editor, data: { ...editor.data, point } })
        setDrawing(null)
      }
      if (drawing === 'polygon' && (editor.data.polygon?.length ?? 0) < 80) {
        setEditor({ ...editor, data: { ...editor.data, polygon: [...(editor.data.polygon ?? []), point] } })
      }
    } else if (editor.kind === 'segment') {
      if (drawing === 'line' && (editor.data.geometry[0]?.length ?? 0) < 400) {
        setEditor({ ...editor, data: { ...editor.data, geometry: [[...(editor.data.geometry[0] ?? []), point]] } })
      }
      if (drawing === 'count' && editor.data.measurement) {
        setEditor({ ...editor, data: { ...editor.data, measurement: { ...editor.data.measurement, point } } })
        setDrawing(null)
      }
    }
  }
  const draft = editor?.kind === 'zone'
    ? { point: editor.data.point[0] ? editor.data.point : null, polygon: editor.data.polygon ?? [] }
    : editor?.kind === 'segment' ? { line: editor.data.geometry[0], count: editor.data.measurement?.point } : {}

  async function download() {
    setExportError('')
    setExporting(true)
    try {
      const response = await fetch('/api/traffic?' + new URLSearchParams({ ...filters, export: 'pdf' }), { cache: 'no-store' })
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Export PDF indisponible.')
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'black-baril-trafic-routier.pdf'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export PDF indisponible.')
    } finally {
      setExporting(false)
    }
  }
  return <div className={`bb-module-page ${styles.workspace}`}>
    <ModuleHeader title="Trafic routier" icon={Route} description="Croisez les flux mesurés, l’accès aux stations et la demande de proximité."
      actions={workspace.permissions.export && <Button variant="outline" size="sm" disabled={exporting} onClick={() => void download()}><FileDown/>{exporting ? 'Préparation…' : 'Exporter le PDF'}</Button>}/>
    {message && <p role="status" className={styles.notice}>{message}</p>}
    {exportError && <p role="alert" className={styles.error}>{exportError}</p>}
    <div className={styles.filters}>
      <label>Gouvernorat<select value={filters.governorate} onChange={e => patchFilters({ governorate: e.target.value })}>
        <option value="">Tous les gouvernorats autorisés</option>{workspace.governorates.map(name => <option key={name} value={name}>{lieu.gouv(name)}</option>)}</select></label>
      <label>Type de route<select value={filters.roadClass} onChange={e => patchFilters({ roadClass: e.target.value as TrafficFilters['roadClass'] })}>
        <option value="">Tous les types</option>{Object.entries(ROAD_CLASSES).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label>Tronçon<select value={filters.segmentId} onChange={e => patchFilters({ segmentId: e.target.value })}>
        <option value="">Tous les tronçons</option>{filteredRoads.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label>
      <label>Enseigne<select value={filters.brand} onChange={e => patchFilters({ brand: e.target.value })}>
        <option value="">Toutes les enseignes autorisées</option>{brands.map(([slug,name]) => <option key={slug} value={slug}>{name}</option>)}</select></label>
    </div>
    <ModuleTabs value={tab} onChange={value => { if (value !== 'map') { setDrawing(null); setFullscreen(null) } setTab(value) }} items={tabs} label="Trafic routier">
      {tab === 'map' && <section ref={mapSection} className={styles.mapSection} data-fullscreen={fullscreen ?? undefined} aria-label="Carte du trafic routier">
        <div className={styles.mapBar}>
          <div className={styles.layerSwitches}><Layers size={16} aria-hidden/>{Object.entries(layerLabels).map(([key,label]) =>
            <label key={key}><input type="checkbox" checked={layers[key as MapLayer]} onChange={event => setLayers({ ...layers, [key]: event.target.checked })}/>{label}</label>)}</div>
          <div className={styles.mapActions}>
            <label className={styles.mapMode}><span>Fond de carte</span><select aria-label="Fond de carte" value={basemap} onChange={event => setBasemap(event.target.value as BasemapId)}>
              {Object.entries(BASEMAPS).map(([id, base]) => <option key={id} value={id}>{base.label}</option>)}
            </select></label>
            <label className={styles.mapMode}><span>Couleur</span><select value={colorMode} onChange={e => setColorMode(e.target.value as typeof colorMode)}><option value="flow">Volume journalier</option><option value="heavy">Part poids lourds</option></select></label>
            <Button size="sm" variant="outline" onClick={() => { setFocus(null); setFrame(frame + 1) }}><Crosshair/>Cadrer</Button>
            <Button size="sm" variant="outline" onClick={() => void toggleFullscreen()}>
              {fullscreen ? <Minimize aria-hidden/> : <Maximize aria-hidden/>}{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            </Button>
          </div>
        </div>
        <div className={styles.mapLayout}>
          <div className={styles.mapFrame}>
            <TrafficMap basemap={basemap} selection={selection} layers={layers} colorMode={colorMode} picked={picked} onPick={pick => { if (!editor) setPicked(pick) }}
              frame={frame} focus={focus} drawing={drawing} onDraw={applyPoint} draft={draft}/>
            {drawing && <p className={styles.drawPrompt} role="status">{drawLabels[drawing]}</p>}
            <div className={styles.legend} aria-label="Légende cartographique">
              {layers.roads && <><strong>{colorMode === 'flow' ? 'Flux au poste (véh./j)' : 'Part poids lourds au poste'}</strong>
                <div className={styles.legendItems}>{(colorMode === 'flow'
                  ? [['#58bab0','< 5 000'],['#8ccf74','5–15 000'],['#e8b255','15–30 000'],['#d57b64','≥ 30 000']]
                  : [['#58bab0','< 5 %'],['#e8b255','5–15 %'],['#d57b64','≥ 15 %'],['#a0aeb0','Inconnue']]).map(([color,text]) =>
                  <span key={text}><i style={{ backgroundColor: color }}/>{text}</span>)}</div>
                <small>Épaisseur selon le volume · gris hors comptage</small></>}
              {layers.stations && <small><i className={styles.ownDot}/> Mon réseau · couleur de l’enseigne</small>}
              {layers.zones && <small><i className={styles.zoneDot}/> Repère ou périmètre d’étude</small>}
            </div>
          </div>
          <aside className={styles.side} aria-label="Fiche cartographique">
            {editor ? <TrafficEditor key={editor.kind + ':' + (editor.entry?.id ?? 'new')} entry={editor} workspace={workspace} onChange={setEditor}
              drawing={drawing} onDrawing={setDrawing} onClose={closeEditor} onSaved={async () => {
                closeEditor()
                setMessage('Fiche enregistrée dans votre enseigne.')
                await reload().catch(() => setMessage('Fiche enregistrée. Actualisez la page si elle ne s’affiche pas encore.'))
              }}/>
              : hasPick ? <>
                <DetailHeader title={zone?.name ?? segment?.code ?? station?.name ?? ''} tag={zone ? ZONE_TYPES[zone.zoneType] : segment ? segment.name : station?.brandName ?? ''}
                  close={() => setPicked(null)}/>
                {segment && <SegmentDetail row={segment} count={stats.segments.find(item => item.segment.id === segment.id)?.linked.size ?? 0}
                  edit={!segment.shared && workspace.permissions.update ? () => editEntry(segment) : undefined}/>}
                {zone && <ZoneDetail row={zone} segments={workspace.segments} edit={!zone.shared && workspace.permissions.update ? () => editEntry(zone) : undefined}/>}
                {station && <StationDetail row={station} links={workspace.links.filter(link => link.stationId === station.id)} segments={workspace.segments}
                  create={workspace.permissions.create ? () => newEntry('link', station.id) : undefined} edit={workspace.permissions.update ? editEntry : undefined}/>}
              </> : <>
                <DetailHeader title={lieu.gouv(filters.governorate) || 'Périmètre autorisé'} tag={filters.governorate === PILOT_GOVERNORATE ? 'Pilote · ' + lieu.gouv(PILOT_GOVERNORATE) : 'Sélection cartographique'}/>
                <div className={styles.metrics}>
                  <Metric label="Tronçons" value={selection.segments.length}/>
                  <Metric label="Postes documentés" value={selection.segments.filter(row => row.measurement).length}/>
                  <Metric label="Stations visibles" value={selection.stations.filter(row => row.point).length}/>
                  <Metric label="Zones ou cités" value={selection.zones.length}/>
                </div>
                <div className={styles.sideBody}>
                  <h3>Sur la carte</h3>
                  {selection.segments.slice(0, 5).map(row => <button key={row.id} type="button" className={styles.shortcut} onClick={() => locate({ kind: 'segment', id: row.id }, row.measurement?.point ?? row.geometry[0]?.[0])}>
                    <Route size={15}/><span><b>{row.code}</b> · {row.name}</span><ArrowUpRight size={14}/></button>)}
                  {selection.zones.slice(0, 4).map(row => <button key={row.id} type="button" className={styles.shortcut} onClick={() => locate({ kind: 'zone', id: row.id }, row.point)}>
                    <MapPin size={15}/><span>{row.name}</span><ArrowUpRight size={14}/></button>)}
                  {!selection.segments.length && !selection.zones.length && <p>Aucun tronçon ni zone dans cette sélection.</p>}
                  {workspace.permissions.create && <div className={styles.detailActions}><Button size="sm" variant="outline" onClick={() => newEntry('segment')}><Plus/>Tronçon</Button>
                    <Button size="sm" variant="outline" onClick={() => newEntry('zone')}><Plus/>Zone</Button></div>}
                </div>
              </>}
          </aside>
        </div>
      </section>}
      {tab === 'register' && <>
        <div className={styles.registerBar}><div role="group" aria-label="Sous-vues du référentiel" className={styles.registerViews}>
          {scopes.map(item => <Button key={item.id} size="sm" aria-pressed={register === item.id} variant={register === item.id ? 'default' : 'outline'} onClick={() => setRegister(item.id)}>{item.label}</Button>)}
        </div><label>Rechercher<input value={filters.query} maxLength={100} placeholder="Nom ou référence…" onChange={e => patchFilters({ query: e.target.value })}/></label>
          {workspace.permissions.create && (register !== 'station' || workspace.stationsAvailable) && <Button size="sm" onClick={() => newEntry(register === 'station' ? 'link' : register)}>
            <Plus/>{register === 'segment' ? 'Nouveau tronçon' : register === 'station' ? 'Rattacher une station' : 'Nouvelle zone'}</Button>}</div>
        <TrafficRegister register={register} selection={selection} workspace={workspace} locate={locate} indicators={stats}/>
      </>}
      {tab === 'analysis' && <TrafficAnalysis selection={selection} indicators={stats} locate={locate}/>}
    </ModuleTabs>
  </div>
}

function DetailHeader({ title, tag, close }: { title: string; tag: string; close?: () => void }) {
  return <header className={styles.cardHead}><div><p>{tag}</p><h2>{title}</h2></div>{close &&
    <Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={close}><X/></Button>}</header>
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return <div><span>{label}</span><strong>{typeof value === 'number' ? trafficNumber(value) : value}</strong></div>
}

function SegmentDetail({ row, count, edit }: { row: TrafficSegment; count: number; edit?: () => void }) {
  const lieu = useNomLieu()
  const measurement = row.measurement
  return <>
    <div className={styles.metrics}><Metric label={measurement?.kind === 'ESTIMATED' ? 'Flux estimé' : 'TMJA'} value={format(measurement?.vehicles, ' véh./j')}/>
      <Metric label="Poids lourds" value={format(measurement?.heavyPct, ' %')}/><Metric label="Millésime" value={measurement ? String(measurement.year) : '—'}/>
      <Metric label="Stations liées" value={count}/></div>
    <div className={styles.sideBody}>
      <p className={styles.chip}>{ROAD_CLASSES[row.roadClass]} · {lieu.gouv(row.governorate)}</p>
      <h3>{measurement?.post ?? 'Comptage à documenter'}</h3>
      {measurement && <>
        <p>{MEASURE_TYPES[measurement.kind]} · {measurement.source}</p>
        {measurement.note && <p>{measurement.note}</p>}
        {measurement.url && <a href={measurement.url} target="_blank" rel="noreferrer">Consulter la source du comptage <ArrowUpRight size={13}/></a>}
      </>}
      <p className={styles.fieldNote}>Tracé · {row.geometrySource}</p>
      {edit && <Button variant="outline" size="sm" onClick={edit}><Pencil/>Modifier le tronçon</Button>}
    </div>
  </>
}

function ZoneDetail({ row, segments, edit }: { row: TrafficZone; segments: TrafficSegment[]; edit?: () => void }) {
  const lieu = useNomLieu()
  const roads = segments.filter(segment => row.segmentIds.includes(segment.id))
  return <>
    <div className={styles.metrics}><Metric label="Densité" value={LEVELS[row.density]}/><Metric label="Activité" value={LEVELS[row.activity]}/>
      <Metric label="Accessibilité" value={LEVELS[row.accessibility]}/><Metric label="Axes associés" value={roads.length}/></div>
    <div className={styles.sideBody}>
      <p className={styles.chip}>{lieu.gouv(row.governorate)} · {row.polygon ? 'Périmètre d’étude' : 'Repère cartographique'}</p>
      <p><b>Position GPS</b> · {fixedPosition(row.point)}</p>
      {row.population && <p><b>{trafficNumber(row.population.value)} hab.</b> · {row.population.scope}, {row.population.year}<br/>{row.population.source}</p>}
      {roads.length > 0 && <p><b>Axes associés</b> · {roads.map(road => road.code).join(', ')}</p>}
      <h3>Observation</h3><p>{row.note || 'Observation à documenter.'}</p>
      <p className={styles.fieldNote}>{row.source}{row.observedOn && ' · ' + row.observedOn}</p>
      {edit && <Button variant="outline" size="sm" onClick={edit}><Pencil/>Modifier la zone</Button>}
    </div>
  </>
}

function StationDetail({ row, links, segments, create, edit }: { row: TrafficStation; links: TrafficLink[]; segments: TrafficSegment[]; create?: () => void; edit?: (row: TrafficLink) => void }) {
  const lieu = useNomLieu()
  return <div className={styles.sideBody}>
    <p className={styles.chip}>{row.own ? 'Mon réseau' : 'Autre enseigne'} · {lieu.gouv(row.governorate)}</p>
    <h3>Accès et axes</h3>
    {links.map(link => <div key={link.id} className={styles.stationLink}><div><b>{segments.find(segment => segment.id === link.segmentId)?.code} · {DIRECTIONS[link.direction]}</b>
      <p>{link.source} · {link.observedOn}</p>
      {link.sales && <p><b>{trafficNumber(link.sales.litres)} L</b> · {link.sales.kind === 'ACTUAL' ? 'Ventes réelles' : 'Ventes estimées'} · {link.sales.from} au {link.sales.to} · {link.sales.source}</p>}</div>
      {edit && <Button size="icon" variant="ghost" aria-label="Modifier le rattachement" onClick={() => edit(link)}><Pencil/></Button>}</div>)}
    {!links.length && <p>Sens et tronçon à documenter.</p>}
    {!!row.roadLinks?.length && <p className={styles.fieldNote}>Références de Mes stations · {row.roadLinks.map(link => link.code).join(', ')}</p>}
    <h3>Services</h3><p>{row.services.join(' · ') || (row.servicesKnown ? 'Aucun service recensé' : 'Services à documenter')}</p>
    <h3>Concurrent le plus proche</h3><p>{row.nearest ? `${row.nearest.name} · ${trafficNumber(row.nearest.km)} km à vol d’oiseau` : row.aRelever ? 'Position à relever : distance non calculée.' : 'Distance non déterminée dans le périmètre autorisé.'}</p>
    {create && <Button size="sm" variant="outline" onClick={create}><Plus/>Rattacher à un tronçon</Button>}
  </div>
}

type Analysis = ReturnType<typeof trafficIndicators>
type Locate = (pick: TrafficPick, point?: TrafficPoint | null) => void
function DataTable({ heads, children, empty }: { heads: string[]; children: ReactNode; empty: boolean }) {
  if (empty) return <p className={styles.empty}>Aucune donnée dans cette sélection.</p>
  return <div className={styles.tableFrame}><table><thead><tr>{heads.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}

function TrafficRegister({ register, selection, workspace, locate, indicators }: {
  register: TrafficPick['kind']; selection: TrafficSelection; workspace: TrafficWorkspace; locate: Locate; indicators: Analysis
}) {
  const lieu = useNomLieu()
  if (register === 'segment') return <DataTable heads={['Tronçon', 'Gouvernorat / type', 'Flux journalier', 'Poids lourds', 'Stations liées', 'Source']} empty={!selection.segments.length}>
    {indicators.segments.map(({ segment: row, linked }) => <tr key={row.id}>
      <td><button className={styles.tableLink} onClick={() => locate({ kind: 'segment', id: row.id }, row.measurement?.point ?? row.geometry[0]?.[0])}>{row.code} · {row.name}</button></td>
      <td>{lieu.gouv(row.governorate)}<small>{ROAD_CLASSES[row.roadClass]}</small></td>
      <td>{format(row.measurement?.vehicles, ' véh./j')}{row.measurement && <small>{MEASURE_TYPES[row.measurement.kind]} · {row.measurement.year}</small>}</td>
      <td>{format(row.measurement?.heavyPct, ' %')}</td><td>{linked.size}</td><td>{row.measurement?.source ?? 'Comptage à documenter'}</td>
    </tr>)}</DataTable>
  if (register === 'station') {
    const links = workspace.links
    return <>{!workspace.stationsAvailable && <p className={styles.notice}>Le droit de consultation de Mes stations est requis pour afficher le réseau.</p>}
      <DataTable heads={['Station', 'Gouvernorat', 'Tronçon / sens', 'Services', 'Concurrent proche']} empty={!selection.stations.length}>
        {selection.stations.map(row => <tr key={row.id}>
          <td><button className={styles.tableLink} onClick={() => locate({ kind: 'station', id: row.id }, row.point)}>{row.name}</button><small>{row.brandName}</small></td>
          <td>{lieu.gouv(row.governorate)}</td><td>{links.filter(link => link.stationId === row.id).map(link => <div key={link.id}>{workspace.segments.find(segment => segment.id === link.segmentId)?.code} · {DIRECTIONS[link.direction]}</div>)}
            {!links.some(link => link.stationId === row.id) && (row.roadLinks?.map(link => link.code).join(', ') || 'À documenter')}</td>
          <td>{row.services.join(', ') || '—'}</td><td>{row.nearest ? `${row.nearest.name} · ${trafficNumber(row.nearest.km)} km à vol d’oiseau` : row.aRelever ? 'Position à relever' : '—'}</td>
        </tr>)}
      </DataTable></>
  }
  return <DataTable heads={['Zone', 'Gouvernorat / type', 'Repère GPS', 'Axes', 'Activité / accès', 'Observation']} empty={!selection.zones.length}>
    {selection.zones.map(row => <tr key={row.id}>
      <td><button className={styles.tableLink} onClick={() => locate({ kind: 'zone', id: row.id }, row.point)}>{row.name}</button><small>{row.polygon ? 'Périmètre d’étude' : 'Repère'}</small></td>
      <td>{lieu.gouv(row.governorate)}<small>{ZONE_TYPES[row.zoneType]}</small></td><td>{fixedPosition(row.point)}</td>
      <td>{workspace.segments.filter(segment => row.segmentIds.includes(segment.id)).map(segment => segment.code).join(', ') || '—'}</td>
      <td>{LEVELS[row.activity]} / {LEVELS[row.accessibility]}</td><td>{row.note || 'À documenter'}</td>
    </tr>)}</DataTable>
}

function TrafficAnalysis({ selection, indicators, locate }: { selection: TrafficSelection; indicators: Analysis; locate: Locate }) {
  const lieu = useNomLieu()
  const groups = new Map<string, { governorate: string; roadClass: TrafficSegment['roadClass']; brand: string; stations: Set<string> }>()
  const totals = new Map<string, Set<string>>()
  const stations = new Map(selection.stations.filter(row => row.status !== 'CLOSED' && row.status !== 'PROJECT').map(row => [row.id, row]))
  const segments = new Map(selection.segments.map(row => [row.id, row]))
  for (const link of selection.links) {
    const station = stations.get(link.stationId), segment = segments.get(link.segmentId)
    if (!station || !segment) continue
    const area = segment.governorate + ':' + segment.roadClass
    const key = area + ':' + station.brandName
    const group = groups.get(key) ?? { governorate: segment.governorate, roadClass: segment.roadClass, brand: station.brandName, stations: new Set<string>() }
    group.stations.add(station.id)
    groups.set(key, group)
    const total = totals.get(area) ?? new Set<string>()
    total.add(station.id)
    totals.set(area, total)
  }
  return <div className={styles.analysis}>
    <section><h2>Trafic par station rattachée</h2><p>Le ratio utilise le TMJA documenté et les stations rattachées de la sélection, hors fermées et projets. Un tronçon sans rattachement reste à vérifier.</p>
      <DataTable heads={['Axe / gouvernorat', 'TMJA', 'Stations liées', 'Véh./j par station']} empty={!indicators.segments.length}>
        {indicators.segments.map(({ segment, linked, ratio }) => <tr key={segment.id}><td>{segment.code} · {segment.name}<small>{lieu.gouv(segment.governorate)}</small></td>
          <td>{segment.measurement?.kind === 'ANNUAL' ? `${trafficNumber(segment.measurement.vehicles)} · ${segment.measurement.year}` : '—'}</td>
          <td>{linked.size}</td><td>{ratio === null ? linked.size ? 'TMJA à documenter' : 'Rattachements à vérifier' : trafficNumber(ratio)}</td></tr>)}
      </DataTable>
    </section>
    <section><h2>Demande locale et axes bordants</h2><p>Les flux sont lus poste par poste. L’analyse tient compte de la densité, de l’activité et des accès documentés.</p>
      <div className={styles.zoneCards}>{indicators.zones.map(({ zone, stations, status, measured }) => <article key={zone.id} className={styles.zoneCard}>
        <span className={styles.chip}>{status}</span><h3>{zone.name}</h3>
        <p>{LEVELS[zone.density]} en densité · {LEVELS[zone.activity]} en activité · accès {LEVELS[zone.accessibility].toLowerCase()}</p>
        <p>{measured.map(({ segment }) => `${segment.code} · ${trafficNumber(segment.measurement!.vehicles)} véh./j (${segment.measurement!.year})`).join(' / ') || 'Comptages bordants à documenter'}</p>
        <p>{stations.size} station(s) distincte(s) rattachée(s) aux axes associés dans la sélection.</p>
        <Button variant="outline" size="sm" onClick={() => locate({ kind: 'zone', id: zone.id }, zone.point)}>Voir la fiche<ArrowUpRight/></Button>
      </article>)}</div>{!indicators.zones.length && <p className={styles.empty}>Aucune zone dans cette sélection.</p>}
    </section>
    <section><h2>Présence par gouvernorat, type d’axe et enseigne</h2><p>La part est calculée parmi les stations distinctes rattachées dans chaque groupe, selon les filtres.</p>
      <DataTable heads={['Gouvernorat', 'Type de route', 'Enseigne', 'Stations', 'Part des rattachements']} empty={!groups.size}>
        {[...groups].map(([key, group]) => {
          const value = 100 * group.stations.size / totals.get(group.governorate + ':' + group.roadClass)!.size
          return <tr key={key}><td>{lieu.gouv(group.governorate)}</td><td>{ROAD_CLASSES[group.roadClass]}</td><td>{group.brand}</td>
            <td>{group.stations.size}</td><td><div className={styles.bar}><span style={{ width: value + '%' }}/></div>{trafficNumber(value)} %</td></tr>
        })}
      </DataTable>
    </section>
  </div>
}
