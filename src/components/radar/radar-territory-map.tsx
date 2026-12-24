'use client'
import {CartographicControls} from '@/components/map/cartographic-controls'

import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleMarker, GeoJSON, MapContainer, Marker, Pane, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { AdministrativeLayers } from '@/components/map/administrative-layers'
import { MapStatusHostContext } from '@/components/map/map-status-host'
import { stationLogoIcon } from '@/components/map/station-logo-icon'
import { BASEMAPS, type AdministrativeLevel, type BasemapId } from '@/lib/map-basemaps'
import type { AdministrativeBoundaries } from '@/lib/administrative-contract'
import { locatableStation, type TerritoryRow } from '@/lib/radar-territories'
import { mentionPosition } from '@/lib/proximite-stations'
import { cleGouvernorat } from '@/lib/territoire/gouvernorats'
import styles from './radar.module.css'

export type RadarViewport = { center: [number, number]; zoom: number }
type Props = { onBasemap:(base:BasemapId)=>void; onLevels:(levels:Exclude<AdministrativeLevel,'off'>[])=>void; rows: TerritoryRow[]; selectedKey: string | null; onSelect: (key: string) => void; brandSlug: string; basemap: BasemapId; levels: Exclude<AdministrativeLevel, 'off'>[]; frame: number; viewport: RadarViewport | null; onViewport: (value: RadarViewport) => void }

function MapTools({ basemap, onBasemap, levels, onLevels, statusRef, onFrame }: Pick<Props,'onBasemap'|'levels'|'onLevels'>&{ basemap: BasemapId; statusRef: (node: HTMLDivElement | null) => void; onFrame: () => void }) {
  const map = useMap(), ref = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  useEffect(() => { if (ref.current) { L.DomEvent.disableClickPropagation(ref.current); L.DomEvent.disableScrollPropagation(ref.current) } }, [])
  return <div ref={ref} className={styles.mapToolbar} role="toolbar" aria-label="Commandes de la carte du Radar"><button type="button" aria-label="Zoomer la carte du Radar" disabled={zoom >= map.getMaxZoom()} onClick={() => map.zoomIn()}>+</button><button type="button" aria-label="Dézoomer la carte du Radar" disabled={zoom <= map.getMinZoom()} onClick={() => map.zoomOut()}>−</button><button type="button" className={styles.frameButton} onClick={onFrame}>Cadrer</button><CartographicControls inline basemap={basemap} onBasemap={onBasemap} levels={levels} onLevels={onLevels}/><div ref={statusRef} className={styles.mapStatuses}>{basemap !== 'blackbaril' && <span>{BASEMAPS[basemap].label} · fond en ligne</span>}</div></div>
}

function Contents({ rows, selectedKey, onSelect, brandSlug, levels, frame, viewport, onViewport }: Omit<Props, 'basemap'>) {
  const map = useMap()
  const statusHost = useContext(MapStatusHostContext)
  const [boundaries, setBoundaries] = useState<AdministrativeBoundaries | null>(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const [zoom, setZoom] = useState(() => map.getZoom())
  const lastFrame = useRef<string | null>(null)
  const scope = rows.map(row => row.key + ':' + row.stations.map(station => station.id).join(',')).join('|')
  const byKey = useMemo(() => new Map(rows.map(row => [row.key, row])), [rows])
  const visibleCollection = useMemo(() => boundaries ? { ...boundaries.collection, features: boundaries.collection.features.filter(feature => byKey.has(cleGouvernorat(feature.properties.code))) } : null, [boundaries, byKey])
  useMapEvents({ moveend: () => { const center = map.getCenter(); onViewport({ center: [center.lat, center.lng], zoom: map.getZoom() }) }, zoomend: () => setZoom(map.getZoom()) })
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/geography/boundaries?level=governorate', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Contours indisponibles')
      const body: AdministrativeBoundaries = await response.json()
      if (!body.dataset) throw Error('Référentiel indisponible')
      return body
    }).then(value => { if (!controller.signal.aborted) { setBoundaries(value); setFailed(false) } }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [revision])
  useEffect(() => {
    if (!boundaries) return
    const key = scope + ':' + frame
    if (lastFrame.current === key) return
    const initial = lastFrame.current === null
    if (initial && viewport) { lastFrame.current = key; return }
    const target = frame > 0 && selectedKey ? rows.filter(row => row.key === selectedKey) : rows
    const keys = new Set(target.map(row => row.key))
    const collection = { ...boundaries.collection, features: boundaries.collection.features.filter(feature => keys.has(cleGouvernorat(feature.properties.code))) }
    const bounds = L.geoJSON(collection).getBounds()
    for (const row of target) for (const station of row.stations.filter(locatableStation)) bounds.extend([station.lat, station.lng])
    const raf = requestAnimationFrame(() => { lastFrame.current = key; map.invalidateSize({ pan: false }); if (bounds.isValid()) map.fitBounds(bounds, { paddingTopLeft: [30, 65], paddingBottomRight: [30, 65], maxZoom: 12, animate: false }) })
    return () => cancelAnimationFrame(raf)
  }, [map, boundaries, scope, frame, rows, selectedKey, viewport])
  useEffect(() => { const observer = new ResizeObserver(() => map.invalidateSize({ pan: false })); observer.observe(map.getContainer()); return () => observer.disconnect() }, [map])
  return <>
    {statusHost && levels.includes('governorate') && createPortal(<div className="bb-map-inline-status bb-map-boundary-governorate" role="status" title={boundaries ? `${boundaries.dataset?.source} · livraison ${boundaries.dataset?.receivedOn} · contours simplifiés` : undefined}>Gouvernorats · {failed ? 'Indisponibles' : boundaries ? boundaries.collection.features.length : 'Chargement…'}</div>, statusHost)}
    {failed && <div role="alert" className={styles.mapWarning}>Contours indisponibles. <button type="button" onClick={() => setRevision(value => value + 1)}>Réessayer</button></div>}
    {levels.includes('governorate') && boundaries && visibleCollection && <Pane name="radar-governorates" style={{ zIndex: 320 }}><GeoJSON key={`${scope}:${selectedKey}:${boundaries.dataset?.version}`} pane="radar-governorates" data={visibleCollection}
      style={feature => ({ color: cleGouvernorat(feature?.properties.code) === selectedKey ? '#dc8d37' : '#167d99', weight: cleGouvernorat(feature?.properties.code) === selectedKey ? 2.5 : 1.3, fillColor: '#108c98', fillOpacity: cleGouvernorat(feature?.properties.code) === selectedKey ? .1 : .015 })}
      onEachFeature={(feature, layer) => { const key = cleGouvernorat(feature.properties.code), row = byKey.get(key); const label = L.DomUtil.create('span'); label.textContent = `${row?.name ?? feature.properties.name} · ${row?.stations.length ?? 0} stations recensées`; layer.bindTooltip(label, { sticky: true }); layer.on('click', () => onSelect(key)) }} /></Pane>}
    {levels.filter(level => level !== 'governorate').map(level => <AdministrativeLayers key={level} level={level} showControl={false} paneName={`radar-${level}`} />)}
    {rows.flatMap(row => row.stations.filter(locatableStation).map(station => {
      const own = station.brandSlug === brandSlug, icon = zoom >= 10 ? stationLogoIcon(station, false, own) : null
      const tooltip = <Tooltip>{station.name} · {station.brandName}<br />{row.name} · {station.code}{mentionPosition(station)}</Tooltip>
      return icon ? <Marker key={station.id} position={[station.lat, station.lng]} icon={icon} alt={station.name} bubblingMouseEvents={false} eventHandlers={{ click: () => onSelect(row.key) }}>{tooltip}</Marker>
        : <CircleMarker key={station.id} center={[station.lat, station.lng]} radius={own ? 5 : 4} className="bb-radar-station" bubblingMouseEvents={false} pathOptions={{ color: own ? '#108c98' : '#ffffff', weight: own ? 2.5 : 1.3, fillColor: station.brandColor || '#64748b', fillOpacity: .95 }} eventHandlers={{ click: () => onSelect(row.key) }}>{tooltip}</CircleMarker>
    }))}
  </>
}

export default function RadarTerritoryMap(props: Props) {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [localFrame, setLocalFrame] = useState(0)
  return <MapStatusHostContext.Provider value={host}><MapContainer center={props.viewport?.center ?? [34.5, 9.7]} zoom={props.viewport?.zoom ?? 7} minZoom={6} maxZoom={18} zoomControl={false} maxBounds={[[30, 7.3], [37.8, 12.1]]} maxBoundsViscosity={1} style={{ width: '100%', height: '100%', borderRadius: 0 }}>
    <BasemapLayers initial={props.basemap} controls={false} language="fr" vectorTheme="auto" />
    <MapTools onBasemap={props.onBasemap} levels={props.levels} onLevels={props.onLevels} basemap={props.basemap} statusRef={setHost} onFrame={() => setLocalFrame(value => value + 1)} />
    <Contents {...props} frame={props.frame + localFrame} />
  </MapContainer></MapStatusHostContext.Provider>
}
