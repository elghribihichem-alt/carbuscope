'use client'

import { useEffect } from 'react'
import { divIcon, latLngBounds, marker } from 'leaflet'
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { hubDistanceLabel, hubPointColor, type HubBounds, type HubCoordinates, type HubSimulationResult } from '@/lib/hub-simulation'

type Props = {
  result: HubSimulationResult | null; territoryBounds: HubBounds; placing: boolean; placementIndex: number | null; busy: boolean;
  onPlace: (point: HubCoordinates) => void; onMove: (index: number, point: HubCoordinates) => void;
}

function Frame({ result, territoryBounds }: Pick<Props, 'result' | 'territoryBounds'>) {
  const map = useMap()
  useEffect(() => {
    const bounds = latLngBounds([])
    for (const point of result?.points ?? []) {
      const radius = result!.input.radius
      const dy = radius / 110_000
      const dx = radius / (110_000 * Math.cos(point.lat * Math.PI / 180))
      bounds.extend([point.lat - dy, point.lng - dx]).extend([point.lat + dy, point.lng + dx])
    }
    if (!bounds.isValid()) {
      const [west, south, east, north] = territoryBounds
      bounds.extend([south, west]).extend([north, east])
    }
    const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    resize.observe(map.getContainer())
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15, animate: false })
    return () => resize.disconnect()
  }, [map, result, territoryBounds])
  return null
}

function MapPlacement({ placing, busy, onPlace }: Pick<Props, 'placing' | 'busy' | 'onPlace'>) {
  const map = useMapEvents({ click: event => { if (placing && !busy) onPlace(event.latlng) } })
  useEffect(() => {
    map.getContainer().style.cursor = placing ? 'crosshair' : ''
    return () => { map.getContainer().style.cursor = '' }
  }, [map, placing])
  return null
}

function FocusPlacement({ point }: { point?: HubCoordinates }) {
  const map = useMap()
  useEffect(() => { if (point) map.setView([point.lat, point.lng], Math.max(map.getZoom(), 16), { animate: false }) }, [map, point])
  return null
}

function ZoomToPoint({ point }: { point: HubCoordinates }) {
  const map = useMap()
  return <button type="button" className="mt-2 rounded border px-2 py-1" onClick={() => map.setView([point.lat, point.lng], Math.max(map.getZoom(), 16), { animate: false })}>Zoomer sur ce point</button>
}

function createPointIcon(index: number, color: string) {
  return divIcon({
    className: '', iconSize: [26, 26], iconAnchor: [13, 13],
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border:2px solid white;border-radius:50%;background:${color};color:white;font-weight:700;cursor:grab">${index + 1}</span>`,
  })
}

const icons = [0, 1].map(index => createPointIcon(index, hubPointColor(index)))
const approximateIcon = createPointIcon(0, hubPointColor(0, true))
const pointName = (result: HubSimulationResult, index: number) => result.input.placement || result.eligible ? `Point ${index + 1}` : 'Zone approchante'

export default function HubSimulationMap({ result, territoryBounds, placing, placementIndex, busy, onPlace, onMove }: Props) {
  const approximate = Boolean(result && !result.input.placement && !result.eligible)
  const stations = [...new Map(result?.points.flatMap(point => point.links.map(link => [link.id, link] as const)) ?? []).values()]
  return <MapContainer center={[34.5, 9.7]} zoom={7} minZoom={5} maxZoom={18} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
    <BasemapLayers initial="blackbaril" controls={false} language="fr" vectorTheme="auto" />
    <Frame result={result} territoryBounds={territoryBounds} />
    <FocusPlacement point={placementIndex === null ? undefined : result?.points[placementIndex]} />
    <MapPlacement placing={placing} busy={busy} onPlace={onPlace} />
    {result?.points.map((point, index) => <Circle key={index} center={[point.lat, point.lng]} radius={result.input.radius}
      interactive={false} pathOptions={{ color: hubPointColor(index, approximate), dashArray: index ? '6 5' : undefined, weight: 2.5, fillOpacity: 0.08 }} />)}
    {result?.points.flatMap((point, index) => point.links.map(station => <Polyline key={`${index}:${station.id}`}
      positions={[[point.lat, point.lng], [station.lat, station.lng]]} interactive={!placing}
      pathOptions={{ color: station.own ? '#006b59' : '#a94a23', opacity: station.own ? 0.9 : 0.65, weight: station.own ? 3 : 2, dashArray: station.own ? undefined : '5 4' }}>
      <Popup><strong>{station.name}</strong><br />{station.brand} · {hubDistanceLabel(station.distanceM)} à vol d’oiseau{station.status === 'UNKNOWN' && ' · Statut à confirmer'}<br />{pointName(result, index)}</Popup>
    </Polyline>))}
    {result && stations.map(station => <CircleMarker key={station.id} center={[station.lat, station.lng]} interactive={!placing} radius={5} pathOptions={{ color: '#fff', weight: 1.5, fillColor: station.own ? '#006b59' : '#a94a23', fillOpacity: 1 }}>
      <Tooltip>{station.name} · {station.brand}</Tooltip>
      <Popup><strong>{station.name}</strong><br />{station.brand}{station.status === 'UNKNOWN' && ' · Statut à confirmer'}{result.points.map((point, index) => {
        const link = point.links.find(item => item.id === station.id)
        return link && <div key={index}>{pointName(result, index)} · {hubDistanceLabel(link.distanceM)}</div>
      })}</Popup>
    </CircleMarker>)}
    {result?.points.map((point, index) => <Marker key={index} position={[point.lat, point.lng]} icon={approximate ? approximateIcon : icons[index]} draggable={!busy && !placing}
      title={`Implantation ${index + 1} · Déplaçable`} alt={`Implantation ${index + 1}`} eventHandlers={{ dragend: event => {
        const target = event.target as ReturnType<typeof marker>
        const next = target.getLatLng()
        target.setLatLng([point.lat, point.lng])
        onMove(index, { lat: next.lat, lng: next.lng })
      } }}>
      <Tooltip direction="top" offset={[0, -14]}>{point.road.name} · Faites glisser pour déplacer</Tooltip>
      <Popup>{point.road.name}<br />{[point.governorate, point.delegation].filter(Boolean).join(' · ')}<br />{point.lat.toFixed(5)}, {point.lng.toFixed(5)}<br /><ZoomToPoint point={point}/></Popup>
    </Marker>)}
  </MapContainer>
}
