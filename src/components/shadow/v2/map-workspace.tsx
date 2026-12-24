'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import { ChevronDown, ChevronUp, Crosshair, Layers3, ListFilter, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, TriangleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { brandMapColor } from '@/components/shell/brand-logo'
import { useAppStore } from '@/store/app-store'
import { useNetworkFullscreen } from '@/components/stations/network-fullscreen'
import { BASEMAPS, type AdministrativeLevel, type BasemapId } from '@/lib/map-basemaps'
import { shadowMapCategory, shadowMapLegend, type ShadowMapColorMode, type ShadowMapSettings, type ShadowMapViewport } from '@/lib/shadow-v2/map-presentation'
import type { ShadowObservation, ShadowSite, ShadowStationNetwork } from '@/lib/shadow-v2/contracts'
import { shadowNeighbours } from '@/lib/shadow-v2/proximity'
import { positionApprochee } from '@/lib/proximite-stations'
import type { MapLanguage, VectorMapTheme } from '@/lib/vector-basemap'
import { ShadowObservationSummary, ShadowProximityPanel, STATION_STATE_LABELS } from './proximity-panel'
import { ShadowRoadPanel } from './road-panel'
import { ROAD_COLORS, stationsOnRoad, type RoadMapIndex } from '@/lib/road-map'

const TerritoryMap = dynamic(() => import('./territory-map'), {
  ssr: false, loading: () => <div role="status" className="grid h-full place-items-center text-sm text-muted-foreground">Chargement de la carte…</div>,
})
const selectClass = 'h-8 rounded-md border bg-background px-2 text-xs text-foreground'

export function ShadowMapWorkspace({ sites, total, latest, selected, filters, filterNote, settings, onSettings, viewport, onViewport, onSelect, onOpen, revision }: {
  sites: ShadowSite[]
  total: number
  latest: ReadonlyMap<string, ShadowObservation>
  selected: ShadowSite | null
  filters: ReactNode
  filterNote: string
  settings: ShadowMapSettings
  onSettings: (value: ShadowMapSettings) => void
  viewport: ShadowMapViewport | null
  onViewport: (value: ShadowMapViewport) => void
  onSelect: (id: string | null) => void
  onOpen: (id: string) => void
  revision: number
}) {
  const { fullScreen, toggle } = useNetworkFullscreen()
  const [frame, setFrame] = useState(0)
  const session = useAppStore(state => state.session)
  const brandSlug = useAppStore(state => state.brandSlug)
  const [networkResult, setNetworkResult] = useState<{ key: string; data?: ShadowStationNetwork; error?: string } | null>(null)
  const [retry, setRetry] = useState(0)
  const [ownVisible, setOwnVisible] = useState(true)
  const [rivalsVisible, setRivalsVisible] = useState(true)
  const [stationSearch, setStationSearch] = useState('')
  const [stationGovernorate, setStationGovernorate] = useState('ALL')
  const [stationStatus, setStationStatus] = useState('ALL')
  const [stationId, setStationId] = useState<string | null>(null)
  const [radiusKm, setRadiusKm] = useState(2)
  const [showLinks, setShowLinks] = useState(true)
  const [roadCode, setRoadCode] = useState<string | null>(null)
  const [showRoads, setShowRoads] = useState(true)
  const [roadRetry, setRoadRetry] = useState(0)
  const [roadResult, setRoadResult] = useState<{ index?: RoadMapIndex; error?: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/maps/road-index.json', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Références cartographiques indisponibles.')
      return await response.json() as RoadMapIndex
    }).then(index => { if (!controller.signal.aborted) setRoadResult({ index }) })
      .catch(error => { if (!controller.signal.aborted) setRoadResult({ error: error instanceof Error ? error.message : 'Chargement impossible.' }) })
    return () => controller.abort()
  }, [roadRetry])
  const lens = session?.role === 'SUPER_ADMIN' ? `?brand=${encodeURIComponent(brandSlug)}` : ''
  const networkUrl = `/api/shadow/v2/stations${lens}`
  const networkKey = `${session?.id}:${session?.tenantId}:${session?.matrix?.revision}:${lens}:${revision}:${retry}`
  useEffect(() => {
    if (!session?.id) return
    const controller = new AbortController()
    fetch(networkUrl, { signal: controller.signal }).then(async response => {
      const data = await response.json()
      if (!response.ok) throw Error(data.error ?? 'Réseau des stations indisponible.')
      return data as ShadowStationNetwork
    }).then(data => {
      if (!controller.signal.aborted) setNetworkResult({ key: networkKey, data })
    }).catch(error => {
      if (!controller.signal.aborted) setNetworkResult({ key: networkKey, error: error instanceof Error ? error.message : 'Réseau des stations indisponible.' })
    })
    return () => controller.abort()
  }, [networkKey, networkUrl, session?.id])
  const network = networkResult?.key === networkKey ? networkResult.data : undefined
  const networkError = networkResult?.key === networkKey ? networkResult.error : undefined
  const filteredStations = useMemo(() => (network?.stations ?? []).filter(station => {
    const own = station.brandSlug === network?.ownBrandSlug
    const query = stationSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
    const text = [station.name, station.code, station.brandName, station.address, station.gouvernorat, station.delegation]
      .join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
    return (own ? ownVisible : rivalsVisible) && (stationStatus === 'ALL' || station.status === stationStatus)
      && (stationGovernorate === 'ALL' || station.governorateCode === stationGovernorate) && (!query || text.includes(query))
  }), [network, ownVisible, rivalsVisible, stationSearch, stationGovernorate, stationStatus])
  const stations = useMemo(() => stationsOnRoad(filteredStations, roadCode), [filteredStations, roadCode])
  const roads = useMemo(() => ({ enabled: showRoads && settings.basemap === 'blackbaril', selected: roadCode,
    references: network?.roadReferences ?? [], index: roadResult?.index ?? null }), [showRoads, settings.basemap, roadCode, network?.roadReferences, roadResult])
  const selectRoad = useCallback((code: string | null) => {
    setRoadCode(code)
    setStationId(null)
    onSelect(null)
    onSettings({ ...settings, panelOpen: true, ...(code ? { basemap: 'blackbaril' } : {}) })
    if (code) setShowRoads(true)
  }, [onSettings, onSelect, settings])
  const stationGovernorates = useMemo(() => [...new Map((network?.stations ?? []).flatMap(station => station.governorateCode ? [[station.governorateCode, station.gouvernorat] as const] : []))].sort((a, b) => a[1].localeCompare(b[1], 'fr')), [network])
  const brands = useMemo(() => [...new Map(stations.map(station => [station.brandSlug, { slug: station.brandSlug, name: station.brandName }])).values()], [stations])
  const selectedStation = !selected ? stations.find(station => station.id === stationId) ?? null : null
  const legend = shadowMapLegend(sites, latest, settings.coloring)
  const warnings = sites.filter(site => site.location.status === 'REVIEW').length
  const selectedVisible = selected && sites.some(site => site.id === selected.id)
  const category = selected && shadowMapCategory(selected, latest.get(selected.id), settings.coloring)
  const activeSite = selectedVisible ? selected : null
  const origin = selectedStation ?? activeSite
  const nearbySites = useMemo(() => selectedStation && !positionApprochee(selectedStation) ? shadowNeighbours(selectedStation, sites, radiusKm) : [], [selectedStation, sites, radiusKm])
  const nearbyStations = useMemo(() => activeSite ? shadowNeighbours(activeSite, stations.filter(s => !positionApprochee(s)), radiusKm) : [], [activeSite, stations, radiusKm])
  const links = origin && showLinks ? (selectedStation
    ? nearbySites.map(row => ({ id: row.item.id, lat: row.item.lat, lng: row.item.lng, color: '#c05d32' }))
    : nearbyStations.map(row => ({ id: row.item.id, lat: row.item.lat, lng: row.item.lng, color: row.item.brandSlug === network?.ownBrandSlug ? '#2563eb' : '#dc3545' }))) : []
  const update = (value: Partial<ShadowMapSettings>) => onSettings({ ...settings, ...value })
  const selectSite = (id: string | null) => {
    setStationId(null)
    onSelect(id)
    if (id) update({ panelOpen: true })
  }
  const selectStation = (id: string | null) => {
    setStationId(id)
    onSelect(null)
    if (id) update({ panelOpen: true })
  }

  const content = <section aria-label="Carte du recensement Shadow Market"
    className={`flex min-w-0 flex-col border-0 bg-background text-foreground shadow-none ${fullScreen ? 'bb-lagune fixed inset-0 z-40' : '-mx-4 flex-1 md:-mx-6'}`}
    style={{ height: fullScreen ? 'var(--bb-desktop-viewport,100dvh)' : undefined, minHeight: fullScreen ? undefined : 480,
      width: fullScreen ? 'calc(100vw / var(--bb-desktop-scale,1))' : undefined }}>
    <div className="flex shrink-0 items-center gap-3 overflow-x-auto bg-muted/20 px-4 py-2 md:px-6" role="group" aria-label="Outils cartographiques">
      <Button size="icon" variant="ghost" title={settings.panelOpen ? 'Replier le panneau' : 'Afficher le panneau'} aria-label={settings.panelOpen ? 'Replier le panneau' : 'Afficher le panneau'} aria-expanded={settings.panelOpen} aria-controls="shadow-map-sidebar" onClick={() => update({ panelOpen: !settings.panelOpen })}>
        {settings.panelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
      </Button>
      <label className="grid shrink-0 gap-1 text-[11px] text-muted-foreground">Fond de carte
        <select className={selectClass} value={settings.basemap} onChange={event => update({ basemap: event.target.value as BasemapId })}>
          {(['blackbaril', 'osm', 'topo', 'clair', 'noir'] as BasemapId[]).map(id => <option key={id} value={id}>{BASEMAPS[id].label}</option>)}
        </select>
      </label>
      {settings.basemap === 'blackbaril' && <>
        <label className="grid shrink-0 gap-1 text-[11px] text-muted-foreground">Langue du fond
          <select aria-label="Langue du fond" className={selectClass} value={settings.language} onChange={event => update({ language: event.target.value as MapLanguage })}>
            <option value="fr">Français</option><option value="en">English</option>
          </select>
        </label>
        <label className="grid shrink-0 gap-1 text-[11px] text-muted-foreground">Style du fond
          <select aria-label="Style du fond" className={selectClass} value={settings.vectorTheme} onChange={event => update({ vectorTheme: event.target.value as VectorMapTheme })}>
            <option value="auto">Selon le thème</option><option value="light">Clair</option><option value="dark">Sombre</option>
          </select>
        </label>
      </>}
      <label className="grid shrink-0 gap-1 text-[11px] text-muted-foreground">Limites administratives
        <select aria-label="Limites administratives" className={selectClass} value={settings.boundaries} onChange={event => update({ boundaries: event.target.value as AdministrativeLevel })}>
          <option value="off">Masquées</option><option value="district">Districts de mon enseigne</option><option value="governorate">Gouvernorats</option><option value="delegation">Délégations</option>
        </select>
      </label>
      <label className="grid shrink-0 gap-1 text-[11px] text-muted-foreground">Couleurs
        <select className={selectClass} value={settings.coloring} onChange={event => update({ coloring: event.target.value as ShadowMapColorMode })}>
          <option value="validation">Validation · dernier relevé</option><option value="typology">Typologie du point</option>
        </select>
      </label>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => setFrame(value => value + 1)} title="Cadrer les points filtrés"><Crosshair className="h-4 w-4" />Cadrer</Button>
        <Button size="icon" variant="ghost" onClick={toggle} title={fullScreen ? 'Quitter le plein écran' : 'Plein écran'} aria-label={fullScreen ? 'Quitter le plein écran' : 'Plein écran'}>
          {fullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </Button>
      </div>
    </div>

    <div className="flex min-h-0 flex-1">
      <aside id="shadow-map-sidebar" aria-label="Filtres et sélection" hidden={!settings.panelOpen}
        className="w-[270px] max-w-[45%] shrink-0 overflow-y-auto border-r bg-muted/15">
        <div className="border-b px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">Lecture du territoire</p>
          <p className="mt-1 text-sm"><strong>{sites.length}</strong> point{sites.length === 1 ? '' : 's'} affiché{sites.length === 1 ? '' : 's'} <span className="text-muted-foreground">/ {total}</span></p>
        </div>
        <ShadowRoadPanel references={network?.roadReferences ?? []} index={roads.index} error={roadResult?.error}
          selected={roadCode} visible={roads.enabled} stations={filteredStations} ownBrand={network?.ownBrandSlug}
          onSelect={selectRoad} onStation={selectStation} onRetry={() => setRoadRetry(value => value + 1)}
          onVisible={value => { setShowRoads(value); if (value) update({ basemap: 'blackbaril' }) }} />
        {settings.boundaries === 'district' && <details open className="space-y-3 border-b px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Contours des districts</summary>
          <div className="space-y-3 pt-3">
            <label className="flex items-center justify-between gap-2 text-xs">Couleur du contour
              <input type="color" aria-label="Couleur du contour des districts" className="h-8 w-12 cursor-pointer rounded border bg-background p-1"
                value={settings.districtStyle.color} onChange={event => update({ districtStyle: { ...settings.districtStyle, color: event.target.value } })} />
            </label>
            <label className="grid gap-2 text-xs">Épaisseur du contour
              <select aria-label="Épaisseur du contour des districts" className={selectClass} value={settings.districtStyle.weight}
                onChange={event => update({ districtStyle: { ...settings.districtStyle, weight: Number(event.target.value) } })}>
                <option value="1">Fin</option><option value="2.5">Standard</option><option value="4">Épais</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={settings.districtStyle.dashed} onChange={event => update({ districtStyle: { ...settings.districtStyle, dashed: event.target.checked } })} />Contours en pointillés
            </label>
            <p className="text-[11px] leading-relaxed text-muted-foreground">Le découpage suit les gouvernorats rattachés dans Administration · Paramètres · Districts du réseau.</p>
          </div>
        </details>}
        <details className="border-b px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium"><ListFilter className="mr-2 inline h-4 w-4" />Filtres du recensement</summary>
          <div className="mt-3 [&_input]:w-full [&_input]:min-w-0 [&_select]:w-full [&_select]:min-w-0">{filters}</div>
          {filterNote && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{filterNote}</p>}
        </details>
        <details open={networkError ? true : undefined} className="space-y-3 border-b px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Réseau des stations</summary>
          {networkError ? <div role="alert" className="space-y-2 pt-3 text-xs text-destructive">
            <p>{networkError}</p>
            <Button variant="outline" size="sm" onClick={() => setRetry(value => value + 1)}>Réessayer</Button>
          </div> : !network ? <p role="status" className="pt-3 text-xs text-muted-foreground">Chargement du référentiel…</p> : <div className="space-y-3 pt-3">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={ownVisible} onChange={event => setOwnVisible(event.target.checked)} />Mon enseigne
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={rivalsVisible} onChange={event => setRivalsVisible(event.target.checked)} />Enseignes concurrentes
            </label>
            <Input aria-label="Rechercher une station" placeholder="Station, enseigne, adresse…" className="h-8 text-xs"
              value={stationSearch} onChange={event => setStationSearch(event.target.value)} />
            <select aria-label="Gouvernorat des stations" className={`${selectClass} w-full`}
              value={stationGovernorate} onChange={event => setStationGovernorate(event.target.value)}>
              <option value="ALL">Tous les gouvernorats</option>
              {stationGovernorates.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
            <select aria-label="État des stations" className={`${selectClass} w-full`}
              value={stationStatus} onChange={event => setStationStatus(event.target.value)}>
              <option value="ALL">Tous les états des stations</option>
              {Object.entries(STATION_STATE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <label className="grid gap-1.5 text-xs">Consulter une station
              <select aria-label="Consulter une station" className={`${selectClass} w-full`} value={selectedStation?.id ?? ''}
                onChange={event => selectStation(event.target.value || null)}>
                <option value="">Choisir une station…</option>
                {stations.map(station => <option key={station.id} value={station.id}>{station.code} · {station.name}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">{stations.length} / {network.stations.length} stations dans votre périmètre autorisé.</p>
            {network.omittedPositions > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{network.omittedPositions} position(s) à compléter ou corriger.</p>}
          </div>}
        </details>
        <div className="space-y-3 px-4 py-4">
          <label className="grid gap-2 text-xs font-medium">Consulter un point
            <select className={`${selectClass} w-full min-w-0`} value={selectedVisible ? selected.id : ''} onChange={event => selectSite(event.target.value || null)}>
              <option value="">Choisir dans le résultat…</option>
              {sites.map(site => <option key={site.id} value={site.id}>{site.code} · {site.label}</option>)}
            </select>
          </label>
          {selected ? <article className="space-y-3 rounded-lg border bg-background p-3">
            <div className="flex items-start justify-between gap-2">
              <div><span className="text-[10px] text-muted-foreground">{selected.code}</span><h3 className="mt-1 text-sm font-semibold break-words">{selected.label}</h3></div>
              <button type="button" className="rounded p-1 hover:bg-muted" aria-label="Effacer la sélection" onClick={() => selectSite(null)}><X className="h-4 w-4" /></button>
            </div>
            {category && <p className="flex items-center gap-2 text-xs"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: category.color }} />{category.label}</p>}
            <p className="text-xs leading-relaxed text-muted-foreground">{[...selected.location.governorates, ...selected.location.delegations].map(area => area.name).join(' · ') || 'Territoire à vérifier'}{selected.address && <><br />{selected.address}</>}</p>
            {selected.location.status === 'REVIEW' && <p className="text-xs text-amber-700 dark:text-amber-300"><TriangleAlert className="mr-1 inline h-3.5 w-3.5" />Rattachement à examiner</p>}
            <ShadowObservationSummary observation={latest.get(selected.id)} />
            {!selectedVisible && <p role="status" className="text-xs text-muted-foreground">Ce point est hors des filtres actuels. La sélection est conservée.</p>}
            <Button size="sm" variant="outline" className="h-auto min-h-8 w-full whitespace-normal py-2" onClick={() => onOpen(selected.id)}>{selectedVisible ? 'Consulter les observations' : 'Réinitialiser les filtres et consulter'}</Button>
          </article> : !selectedStation && <p className="text-xs leading-relaxed text-muted-foreground">Sélectionnez un point sur la carte pour consulter sa fiche ici.</p>}
        </div>
        <ShadowProximityPanel station={selectedStation} site={activeSite} nearbyStations={nearbyStations} nearbySites={nearbySites}
          latest={latest} radiusKm={radiusKm} showLinks={showLinks} onRadius={setRadiusKm} onLinks={setShowLinks}
          onStation={selectStation} onSite={selectSite} onOpen={onOpen} />
        {links.length > 80 && <p className="px-4 pb-4 text-xs text-muted-foreground">Les 80 liaisons les plus proches sont dessinées. Les {links.length} résultats restent consultables dans la liste.</p>}
      </aside>

      <div className="relative min-h-0 min-w-0 flex-1 isolate">
        <TerritoryMap sites={sites} stations={stations} selectedStationId={selectedStation?.id ?? null}
          roads={roads} onRoadSelect={selectRoad}
          origin={origin} radiusKm={radiusKm} links={links.slice(0, 80)} onStationSelect={selectStation}
          latest={latest} selectedId={selected?.id ?? null} settings={settings} frame={frame}
          viewport={viewport} onViewport={onViewport} onSelect={selectSite} onOpen={onOpen} />
        <div role="status" aria-live="polite" className="pointer-events-none absolute left-14 top-3 z-[450] rounded-md border bg-background/95 px-3 py-2 text-xs shadow-sm">
          {sites.length} points · {stations.length} stations{!network && !networkError ? ' · chargement…' : ''}
        </div>
        <div role="region" aria-label="Légende de la carte" className="absolute bottom-8 left-3 right-3 z-[450] max-h-[35%] overflow-y-auto rounded-lg border bg-background/95 text-foreground shadow-sm backdrop-blur-sm">
          <div className="flex items-center gap-3 px-3 py-2">
            <button type="button" className="flex shrink-0 items-center gap-2 rounded text-xs font-medium" onClick={() => update({ legendOpen: !settings.legendOpen })} aria-expanded={settings.legendOpen} aria-controls="shadow-map-legend">
              <Layers3 className="h-4 w-4" />Légende{settings.legendOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
            <span className="text-[11px] text-muted-foreground">{sites.length ? settings.coloring === 'validation' ? 'État de l’observation la plus récente' : 'Nature du point recensé' : 'Enseignes du référentiel'}</span>
          </div>
          <div id="shadow-map-legend" hidden={!settings.legendOpen} className="overflow-x-auto px-3 pb-3">
            <ul className="flex w-max items-center gap-5 text-xs" aria-label="Signification des symboles">
              {brands.map(brand => <li key={brand.slug} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: brandMapColor(brand.slug) }} aria-hidden />
                {brand.name}{brand.slug === network?.ownBrandSlug ? ' · mon enseigne' : ''}
              </li>)}
              {legend.map(entry => <li key={entry.key} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full border border-black/10" style={{ background: entry.color }} />{entry.label}<span className="text-muted-foreground">{entry.count}</span></li>)}
              {roads.enabled && <>
                <li className="flex items-center gap-2"><span className="w-5 border-t-[3px]" style={{ borderColor: ROAD_COLORS.motorway }} />Autoroutes</li>
                <li className="flex items-center gap-2"><span className="w-5 border-t-[3px]" style={{ borderColor: ROAD_COLORS.national }} />Routes principales</li>
                {roadCode && <li className="flex items-center gap-2"><span className="w-5 border-t-[3px]" style={{ borderColor: ROAD_COLORS.selected }} />{roadCode} sélectionné</li>}
              </>}
              {settings.boundaries !== 'off' && <li className="flex items-center gap-2">
                <span aria-hidden className="w-5 shrink-0" style={{
                  borderTopColor: settings.boundaries === 'district' ? settings.districtStyle.color : settings.boundaries === 'governorate' ? '#167d99' : '#bd7046',
                  borderTopWidth: settings.boundaries === 'district' ? settings.districtStyle.weight : 1.8,
                  borderTopStyle: settings.boundaries === 'delegation' || settings.boundaries === 'district' && settings.districtStyle.dashed ? 'dashed' : 'solid',
                }} />
                {settings.boundaries === 'district' ? 'Districts de mon enseigne' : settings.boundaries === 'governorate' ? 'Gouvernorats' : 'Délégations'}
              </li>}
              {warnings > 0 && <li className="flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-amber-600" />Rattachement à examiner<span className="text-muted-foreground">{warnings}</span></li>}
              {selectedVisible && <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-full border-2 border-white bg-[#123b53] shadow-[0_0_0_1px_#64748b]" />Point sélectionné</li>}
              {!sites.length && <li className="text-muted-foreground">Aucun point Shadow Market dans ce résultat.</li>}
            </ul>
          </div>
        </div>
      </div>
    </div>
  </section>

  return fullScreen ? createPortal(content, document.body) : content
}
