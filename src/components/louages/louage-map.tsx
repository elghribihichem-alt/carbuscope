'use client'

import { useEffect, useRef, useState } from 'react'
import { MapContainer, CircleMarker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { AdministrativeLayers } from '@/components/map/administrative-layers'
import type { BasemapId, AdministrativeLevel } from '@/lib/map-basemaps'
import { LOUAGE_CATEGORIES, hourlyShare, lineMetrics, lineName, type LouageLine } from '@/lib/louages'
import { LOUAGE_STATION_CATALOG, LOUAGE_MAP_STATIONS, groupLouageStations, type LouageStation } from '@/lib/louage-reference'
import { useNomLieu } from '@/components/territoire/lieux'
import { ImportedRouteLayer } from './imported-route-layer'
import { MapStatusHostContext } from '@/components/map/map-status-host'
import { LouageMapToolbar } from './louage-map-toolbar'

export type LouageMapViewport = { center: [number, number]; zoom: number }
type Props = { onBasemap:(base:BasemapId)=>void; onBoundaries:(levels:Exclude<AdministrativeLevel,'off'>[])=>void; lines: LouageLine[]; focusedId: string | null; onSelect: (id: string | null) => void; basemap: BasemapId; boundaries: Exclude<AdministrativeLevel, 'off'>[]; hour: number; multiplier: number; stationsVisible: boolean; importedVisible: boolean; importedSelected: boolean; importedFrame: number; onImportedSelect: () => void; filtersOpen: boolean; onToggleFilters: () => void; fullScreen: boolean; onToggleFullscreen: () => void; viewport: LouageMapViewport | null; onViewport: (value: LouageMapViewport) => void; playbackOpen: boolean; onClosePlayback: () => void }
function Frame({ lines, stations, viewport, onViewport }: { lines: LouageLine[]; stations: readonly LouageStation[]; viewport: LouageMapViewport | null; onViewport: (value: LouageMapViewport) => void }) {
  const map = useMap()
  const lastKey = useRef<string | null>(null)
  const key = lines.map(line => line.id).join('|') + ':' + stations.map(station => station.id).join('|')
  useMapEvents({ moveend: () => { const point = map.getCenter(); onViewport({ center: [point.lat, point.lng], zoom: map.getZoom() }) } })
  useEffect(() => {
    if (lastKey.current === key) return
    const initial = lastKey.current === null
    lastKey.current = key
    if (initial && viewport) return
    const points: [number, number][] = [...lines.flatMap(line => [[line.origin.lat, line.origin.lng], [line.destination.lat, line.destination.lng]] as [number, number][]), ...stations.map(station => [station.lat, station.lng] as [number, number])]
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [65, 65], maxZoom: 10, animate: false })
  }, [map, key, lines, stations, viewport])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}
const NO_STATIONS: readonly LouageStation[] = []
const suppliedIds = new Set(LOUAGE_STATION_CATALOG.map(station => station.id))
export default function LouageMap({ lines, focusedId, onSelect, basemap, boundaries, hour, multiplier, stationsVisible, importedVisible, importedSelected, importedFrame, onImportedSelect, filtersOpen, onToggleFilters, fullScreen, onToggleFullscreen, viewport, onViewport, playbackOpen, onClosePlayback, onBasemap, onBoundaries }: Props) {
  const lieu = useNomLieu()
  const [statusHost, setStatusHost] = useState<HTMLDivElement | null>(null)
  const stations = stationsVisible ? LOUAGE_MAP_STATIONS : NO_STATIONS
  const termini = [...new Map(lines.flatMap(line => [line.origin, line.destination]).filter(item => !suppliedIds.has(item.id)).map(item => [item.id, item])).values()]
  return <MapStatusHostContext.Provider value={statusHost}><MapContainer center={viewport?.center ?? [35.9, 10.1]} zoom={viewport?.zoom ?? 8} zoomControl={false} minZoom={6} maxZoom={18} maxBounds={[[30, 7.3], [37.8, 12.1]]} maxBoundsViscosity={1}
    style={{ width: '100%', height: '100%', borderRadius: 0 }}>
    <LouageMapToolbar onBasemap={onBasemap} levels={boundaries} onLevels={onBoundaries} statusRef={setStatusHost} basemap={basemap} filtersOpen={filtersOpen} onToggleFilters={onToggleFilters} fullScreen={fullScreen} onToggleFullscreen={onToggleFullscreen} />
    <BasemapLayers initial={basemap} controls={false} language="fr" vectorTheme="auto" />
    {boundaries.map((level, index) => <AdministrativeLayers key={level} level={level} showControl={false} paneName={`louages-${level}`} statusOffset={55 + index * 42} />)}
    <Frame lines={lines} stations={stations} viewport={viewport} onViewport={onViewport} />
    {lines.map(line => {
      const trips = lineMetrics(line, multiplier, 0, 0).trips
      return <Polyline key={line.id} positions={[[line.origin.lat, line.origin.lng], [line.destination.lat, line.destination.lng]]}
        pathOptions={{ color: LOUAGE_CATEGORIES[line.category].color, weight: (focusedId === line.id ? 3 : 1.5) + Math.min(6, trips * hourlyShare(hour) / 12), opacity: focusedId === null || focusedId === line.id ? .85 : .3, dashArray: '8 9' }}
        eventHandlers={{ click: () => onSelect(line.id) }}>
        <Tooltip sticky><strong>{lineName(line)}</strong><br />{trips} trajets simples / jour<br />Liaison schématique · aucun itinéraire routé</Tooltip>
      </Polyline>
    })}
    <ImportedRouteLayer visible={importedVisible} selected={importedSelected} frame={importedFrame} onSelect={onImportedSelect} restoreViewport={Boolean(viewport)} playbackOpen={playbackOpen} onClosePlayback={onClosePlayback} />
    {termini.map(item => <CircleMarker key={item.id} center={[item.lat, item.lng]} radius={7} pathOptions={{ color: '#fff', fillColor: '#123b53', fillOpacity: 1, weight: 2 }}>
      <Tooltip>{item.name}<br />Gare / point indicatif de démonstration</Tooltip>
    </CircleMarker>)}
    {groupLouageStations(stations).map(group => {
      const needsReview = group.stations.some(station => station.coordinateStatus === 'DUPLICATE_TO_REVIEW')
      return <CircleMarker key={group.key} center={[group.lat, group.lng]} radius={group.stations.length > 1 ? 11 : 8}
        className="bb-louage-reference-point"
        bubblingMouseEvents={false} eventHandlers={{ click: () => onSelect(null) }}
        pathOptions={{ color: '#ffffff', weight: 2, fillColor: needsReview ? '#b87b0c' : '#0c9380', fillOpacity: 1 }}>
        <Tooltip>{group.stations.length > 1 ? `${group.stations.length} gares · coordonnées identiques à vérifier` : group.stations[0].name}<br />Position fournie · {group.stations[0].receivedOn.split('-').reverse().join('/')}</Tooltip>
        <Popup><strong>{group.stations.length > 1 ? `${group.stations.length} gares au même emplacement fourni` : group.stations[0].name}</strong>
          {group.stations.length > 1 && <p>Coordonnées identiques conservées. Les identités restent distinctes ; positions à confirmer.</p>}
          <ul>{group.stations.map(station => <li key={station.id}>{station.name} · {station.id}<br />{station.setting === 'RURAL' ? 'Rural' : 'Urbain'} · {lieu.gouv(station.governorate)}{station.delegation ? ` · ${station.delegation}` : ''}<br />{station.source}</li>)}</ul>
          <p>Latitude : {group.lat}<br />Longitude : {group.lng}<br />Position livrée, sans vérification terrain indépendante.</p>
        </Popup>
      </CircleMarker>
    })}
  </MapContainer></MapStatusHostContext.Provider>
}
