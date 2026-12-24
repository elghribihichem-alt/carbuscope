'use client'

import { Fragment, useEffect } from 'react'
import { CircleMarker, MapContainer, Pane, Polygon, Polyline, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import type { BasemapId } from '@/lib/map-basemaps'
import { PILOT_CENTER, postBand, trafficNumber, trafficStroke, volumeWidth,
  type TrafficPoint, type TrafficSelection } from '@/lib/road-traffic'
import styles from './traffic.module.css'

export type TrafficPick = { kind: 'segment' | 'station' | 'zone'; id: string }
export type Drawing = 'line' | 'count' | 'point' | 'polygon'
export type MapLayer = 'roads' | 'stations' | 'zones'
type Props = {
  selection: TrafficSelection
  layers: Record<MapLayer, boolean>
  colorMode: 'flow' | 'heavy'
  picked: TrafficPick | null
  onPick: (pick: TrafficPick) => void
  frame: number
  drawing: Drawing | null
  onDraw: (point: TrafficPoint) => void
  draft: { point?: TrafficPoint | null; count?: TrafficPoint | null; line?: TrafficPoint[]; polygon?: TrafficPoint[] }
  focus?: TrafficPoint | null
}
const latlng = ([lng, lat]: TrafficPoint): [number, number] => [lat, lng]

function TrafficLayers({ selection, layers, colorMode, picked, onPick, frame, drawing, onDraw, draft, focus }: Props) {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  useEffect(() => {
    const context = [
      ...selection.segments.flatMap(row => row.geometry.flat()),
      ...selection.zones.map(row => row.point),
    ]
    const points = context.length ? context : selection.stations.flatMap(row => row.point ? [row.point] : [])
    if (points.length) map.fitBounds(L.latLngBounds(points.map(latlng)), { padding: [36, 38], maxZoom: 13, animate: false })
    else map.setView(PILOT_CENTER, 9, { animate: false })
  }, [frame, map, selection])
  useEffect(() => {
    if (focus) map.setView(latlng(focus), Math.max(12, map.getZoom()), { animate: false })
  }, [focus, map])
  useMapEvents({ click: ({ latlng }) => {
    if (drawing) onDraw([Number(latlng.lng.toFixed(6)), Number(latlng.lat.toFixed(6))])
  } })

  return <>
    {layers.zones && <Pane name="traffic-zones" style={{ zIndex: 410 }}>
      {selection.zones.map(row => {
        const active = picked?.kind === 'zone' && picked.id === row.id
        const select = () => onPick({ kind: 'zone', id: row.id })
        const color = active ? '#f0d0ff' : '#bf97d6'
        return <ZoneOverlay key={row.id} point={row.point} polygon={row.polygon} label={row.name} color={color} select={select} drawing={drawing}/>
      })}
    </Pane>}
    {layers.roads && <Pane name="traffic-roads" style={{ zIndex: 420 }}>
      {selection.segments.map(row => {
        const active = picked?.kind === 'segment' && picked.id === row.id
        const select = () => onPick({ kind: 'segment', id: row.id })
        const measure = row.measurement
        const color = measure ? trafficStroke(measure.vehicles, colorMode === 'heavy' ? measure.heavyPct : undefined) : '#aabac2'
        const weight = measure ? volumeWidth(measure.vehicles) : 3
        return <Fragment key={row.id}>
          <Polyline positions={row.geometry.map(line => line.map(latlng))} interactive={!drawing} bubblingMouseEvents={false}
            eventHandlers={{ click: select }} pathOptions={{ color: active ? '#c1dfde' : '#8198a6', weight: active ? 5 : 4, dashArray: '6 5', opacity: .85 }}>
            <Tooltip sticky>{row.code} · {row.name}</Tooltip>
          </Polyline>
          {measure?.point && <>
            <Polyline positions={postBand(row).map(line => line.map(latlng))} interactive={!drawing} bubblingMouseEvents={false} eventHandlers={{ click: select }}
              pathOptions={{ color, weight, opacity: .96, dashArray: measure.kind === 'ESTIMATED' ? '4 5' : undefined }}/>
            <CircleMarker center={latlng(measure.point)} radius={active ? 8 : 6} interactive={!drawing} bubblingMouseEvents={false}
              pathOptions={{ color: '#203638', weight: 2, fillColor: color, fillOpacity: 1 }} eventHandlers={{ click: select }}>
              <Tooltip>{row.code} · {measure.post}<br/>{trafficNumber(measure.vehicles)} véh./j · {measure.year}</Tooltip>
            </CircleMarker>
          </>}
        </Fragment>
      })}
    </Pane>}
    {layers.stations && <Pane name="traffic-stations" style={{ zIndex: 435 }}>
      {selection.stations.flatMap(row => {
        if (!row.point) return []
        const active = picked?.kind === 'station' && picked.id === row.id
        return [<CircleMarker key={row.id} center={latlng(row.point)} radius={active ? 8 : row.own ? 6 : 5} interactive={!drawing} bubblingMouseEvents={false}
          pathOptions={{ color: row.own ? '#91f0d1' : '#f8fafc', fillColor: /^#[0-9a-f]{6}$/i.test(row.brandColor) ? row.brandColor : '#827fa2',
            weight: active || row.own ? 3 : 1.6, fillOpacity: .95 }} eventHandlers={{ click: () => onPick({ kind: 'station', id: row.id }) }}>
          <Tooltip>{row.name}<br/>{row.brandName}</Tooltip>
        </CircleMarker>]
      })}
    </Pane>}
    <Pane name="traffic-drawing" style={{ zIndex: 460, pointerEvents: 'none' }}>
      {!!draft.line?.length && <Polyline positions={draft.line.map(latlng)} interactive={false} pathOptions={{ color: '#f5dc73', weight: 4 }}/>}
      {!!draft.polygon?.length && (draft.polygon.length >= 3
        ? <Polygon positions={draft.polygon.map(latlng)} interactive={false} pathOptions={{ color: '#f6d579', dashArray: '4 4', fillOpacity: .18 }}/>
        : <Polyline positions={draft.polygon.map(latlng)} interactive={false} pathOptions={{ color: '#f6d579', dashArray: '4 4' }}/>)}
      {[...(draft.line ?? []), ...(draft.polygon ?? []), ...(draft.point ? [draft.point] : []), ...(draft.count ? [draft.count] : [])].map((point, index) =>
        <CircleMarker key={index} center={latlng(point)} interactive={false} radius={4} pathOptions={{ color: '#231b16', fillColor: '#f5dc73', fillOpacity: 1, weight: 1.5 }}/>)}
    </Pane>
  </>
}

function ZoneOverlay({ point, polygon, label, color, select, drawing }: { point: TrafficPoint; polygon: TrafficPoint[] | null; label: string; color: string; select: () => void; drawing: Drawing | null }) {
  return <>
    {polygon && <Polygon positions={polygon.map(latlng)} interactive={!drawing} bubblingMouseEvents={false}
      pathOptions={{ color, weight: 2, fillOpacity: .18 }} eventHandlers={{ click: select }}/>}
    <CircleMarker center={latlng(point)} radius={8} interactive={!drawing} bubblingMouseEvents={false}
      pathOptions={{ color, fillColor: '#694682', fillOpacity: 1, weight: 2.5 }} eventHandlers={{ click: select }}>
      <Tooltip>{label}</Tooltip>
    </CircleMarker>
  </>
}

export default function TrafficMap({ basemap, ...props }: Props & { basemap: BasemapId }) {
  return <MapContainer className={props.drawing ? styles.drawingMap : undefined} center={PILOT_CENTER} zoom={9} minZoom={6} maxZoom={18}
    maxBounds={[[29.9, 7.2], [37.9, 12.2]]} maxBoundsViscosity={1} preferCanvas={false}>
    <BasemapLayers initial={basemap} controls={false} language="fr" vectorTheme="dark"/>
    <TrafficLayers {...props}/>
    <ScaleControl position="bottomleft" imperial={false}/>
  </MapContainer>
}
