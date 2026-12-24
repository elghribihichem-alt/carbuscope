'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Circle, CircleMarker, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import '@/lib/leaflet-canvas-guard' // carte démontée pendant un dessin : évite un plantage
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { Button } from '@/components/ui/button'
import { shadowMapCategory, type ShadowMapSettings, type ShadowMapViewport } from '@/lib/shadow-v2/map-presentation'
import type { ShadowObservation, ShadowSite, ShadowStation } from '@/lib/shadow-v2/contracts'
import { brandMapColor } from '@/components/shell/brand-logo'
import { stationLogoIcon } from '@/components/map/station-logo-icon'
import { STATION_STATE_LABELS } from './proximity-panel'
import { mentionPosition } from '@/lib/proximite-stations'
import type { RoadMapPresentation } from '@/lib/road-map'

// Static SVG only: no site data is interpolated into HTML.
const warningIcon = L.divIcon({
  className: '', iconSize: [16, 16], iconAnchor: [-5, 20],
  html: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16"><path d="M12 2 23 22H1Z" fill="#fff7e5" stroke="#a96913" stroke-width="2"/><path d="M12 9v5m0 3v1" stroke="#a96913" stroke-width="2"/></svg>',
})

type Props = {
  sites: ShadowSite[]
  latest: ReadonlyMap<string, ShadowObservation>
  selectedId: string | null
  settings: ShadowMapSettings
  frame: number
  viewport: ShadowMapViewport | null
  onViewport: (value: ShadowMapViewport) => void
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  stations: ShadowStation[]
  selectedStationId: string | null
  onStationSelect: (id: string) => void
  origin: { id: string; lat: number; lng: number } | null
  radiusKm: number
  links: { id: string; lat: number; lng: number; color: string }[]
  roads: RoadMapPresentation
  onRoadSelect: (code: string) => void
}

function MapEffects({ sites, stations, frame, viewport, onViewport, origin, radiusKm, roads }: Pick<Props, 'sites' | 'stations' | 'frame' | 'viewport' | 'onViewport' | 'origin' | 'radiusKm' | 'roads'>) {
  const map = useMap()
  const lastFrame = useRef<number | null>(null)
  const focusKey = origin ? `${origin.id}:${origin.lat}:${origin.lng}:${radiusKm}` : null
  const lastFocus = useRef(viewport ? focusKey : null)
  const roadKey = roads.selected && roads.index ? `${roads.selected}:${roads.index.archive}` : null
  const lastRoad = useRef(viewport ? roadKey : null)
  useMapEvents({ moveend: () => {
    const center = map.getCenter()
    onViewport({ center: [center.lat, center.lng], zoom: map.getZoom() })
  } })
  useEffect(() => {
    if (lastFrame.current === frame) return
    const initial = lastFrame.current === null
    lastFrame.current = frame
    if (initial && viewport) return
    const positions = [...sites, ...stations]
    const bounds = positions.length
      ? L.latLngBounds(positions.map(item => [item.lat, item.lng] as [number, number]))
      : L.latLngBounds([[30.1, 7.4], [37.7, 11.95]])
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 12, animate: false })
  }, [map, frame, sites, stations, viewport])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  useEffect(() => {
    // Preserve the saved viewport when fullscreen remounts the map.
    if (lastFocus.current === focusKey) return
    lastFocus.current = focusKey
    if (origin) map.fitBounds(L.latLng(origin.lat, origin.lng).toBounds(radiusKm * 2000), { padding: [36, 36], maxZoom: 15, animate: false })
  }, [map, focusKey, origin, radiusKm])
  useEffect(() => {
    if (lastRoad.current === roadKey) return
    lastRoad.current = roadKey
    const bounds = roads.selected ? roads.index?.references[roads.selected]?.bounds : undefined
    if (bounds) map.fitBounds([[bounds[1], bounds[0]], [bounds[3], bounds[2]]], { padding: [36, 36], maxZoom: 12, animate: false })
  }, [map, roads, roadKey])
  return null
}

function StationLayer({ stations, selectedStationId, onStationSelect }: Pick<Props, 'stations' | 'selectedStationId' | 'onStationSelect'>) {
  const map = useMap()
  const [view, setView] = useState(() => ({ zoom: map.getZoom(), bounds: map.getBounds() }))
  const update = () => setView({ zoom: map.getZoom(), bounds: map.getBounds() })
  useMapEvents({ moveend: update, zoomend: update, resize: update })
  useEffect(() => {
    const frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [map])
  const bounds = view.bounds.pad(.15)
  return <>{stations.filter(station => bounds.contains([station.lat, station.lng])).map(station => {
    const selected = station.id === selectedStationId
    const icon = stationLogoIcon(station, selected)
    const content = <>
      <Tooltip>{station.name} · {station.brandName} · {STATION_STATE_LABELS[station.status]}{mentionPosition(station)}</Tooltip>
      <Popup>
        <strong>{station.name}</strong>
        <p>{station.brandName} · {station.code}<br />{STATION_STATE_LABELS[station.status]}<br />{station.address}</p>
        <Button size="sm" onClick={() => onStationSelect(station.id)}>Examiner les points proches</Button>
      </Popup>
    </>
    return icon && (view.zoom >= 10 || selected)
      ? <Marker key={station.id} position={[station.lat, station.lng]} icon={icon} alt={station.name}
        title={`${station.name} · ${station.brandName}`} zIndexOffset={selected ? 500 : 0}
        eventHandlers={{ click: () => onStationSelect(station.id) }}>{content}</Marker>
      : <CircleMarker key={station.id} center={[station.lat, station.lng]} radius={selected ? 8 : 5} bubblingMouseEvents={false}
        eventHandlers={{ click: () => onStationSelect(station.id) }}
        pathOptions={{ color: '#ffffff', weight: 1.5, fillColor: brandMapColor(station.brandSlug), fillOpacity: station.status === 'CLOSED' ? .4 : .8 }}>{content}</CircleMarker>
  })}</>
}

export default function ShadowTerritoryMap(props: Props) {
  const { sites, latest, selectedId, settings, viewport, onSelect, onOpen, origin } = props
  const linkRenderer = useMemo(() => L.svg(), [])
  return <MapContainer center={viewport?.center ?? [34.5, 9.5]} zoom={viewport?.zoom ?? 6} minZoom={6} maxZoom={22}
    maxBounds={[[30, 7.3], [37.8, 12.1]]} maxBoundsViscosity={1} preferCanvas
    style={{ height: '100%', width: '100%', minHeight: 0, border: 0, borderRadius: 0, boxShadow: 'none' }}>
    <BasemapLayers initial={settings.basemap} administrativeLevel={settings.boundaries} districtStyle={settings.districtStyle} controls={false} language={settings.language} vectorTheme={settings.vectorTheme} roads={props.roads} onRoadSelect={props.onRoadSelect} />
    <MapEffects sites={sites} stations={props.stations} frame={props.frame} viewport={viewport} onViewport={props.onViewport} origin={props.origin} radiusKm={props.radiusKm} roads={props.roads} />
    {props.origin && <Circle center={[props.origin.lat, props.origin.lng]} radius={props.radiusKm * 1000} interactive={false} pathOptions={{ color: '#147d92', weight: 1.5, fillOpacity: .05 }} />}
    {origin && props.links.map(link => <Polyline key={`${origin.id}:${link.id}`} renderer={linkRenderer} interactive={false}
      className="bb-proximity-link is-animated" positions={[[origin.lat, origin.lng], [link.lat, link.lng]]}
      pathOptions={{ color: link.color, weight: 1.8, opacity: .7, dashArray: '5 9', lineCap: 'round' }} />)}
    <StationLayer stations={props.stations} selectedStationId={props.selectedStationId} onStationSelect={props.onStationSelect} />
    {sites.map(site => {
      const category = shadowMapCategory(site, latest.get(site.id), settings.coloring)
      const selected = selectedId === site.id
      return <CircleMarker key={site.id} center={[site.lat, site.lng]} radius={selected ? 11 : 8} bubblingMouseEvents={false}
        pathOptions={{ color: selected ? '#ffffff' : category.color, fillColor: category.color, weight: selected ? 3 : 2, fillOpacity: .9 }}
        eventHandlers={{ click: () => onSelect(site.id) }}>
        <Tooltip>{site.code} · {site.label} · {category.label}</Tooltip>
        <Popup>
          <strong>{site.label}</strong>
          <p>{site.code}<br />{site.location.governorates.map(area => area.name).join(' / ')}<br />{site.address}</p>
          <p>{category.label}</p>
          {site.location.status === 'REVIEW' && <p>⚠ Rattachement administratif à examiner</p>}
          <Button size="sm" onClick={() => onOpen(site.id)}>Consulter les observations</Button>
        </Popup>
      </CircleMarker>
    })}
    {sites.filter(site => site.location.status === 'REVIEW').map(site => <Marker key={'warning-' + site.id}
      position={[site.lat, site.lng]} icon={warningIcon} interactive={false} keyboard={false} />)}
  </MapContainer>
}
