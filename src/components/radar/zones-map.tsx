'use client'

import { useEffect } from 'react'
import { CircleMarker, GeoJSON, MapContainer, Pane, ScaleControl, Tooltip, useMap } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import type { BasemapId } from '@/lib/map-basemaps'
import type { Point, StationCarte } from '@/lib/stations-carte'
import type { Zone } from '@/lib/zones-sans-station'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
type Props = { zones: Zone[]; stations: StationCarte[]; montrerStations: boolean; cible: boolean; choisie: string | null; cadrage: number; nom: (code: string) => string; onZone: (code: string) => void }

function Contenu({ zones, stations, montrerStations, cible, choisie, cadrage, nom, onZone }: Props) {
  const map = useMap()
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    const bornes = cible ? L.latLngBounds(zones.flatMap(z => { const b = L.geoJSON(z.contour).getBounds(); return [b.getSouthWest(), b.getNorthEast()] })) : null
    map.fitBounds(bornes?.isValid() ? bornes : TUNISIE, { padding: [30, 30], maxZoom: 11, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => {
    const z = zones.find(x => x.code === choisie)
    if (z) map.fitBounds(L.geoJSON(z.contour).getBounds(), { padding: [60, 60], maxZoom: 11, animate: false })
  }, [choisie, map]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Pane name="zones-vides" style={{ zIndex: 410 }}>{zones.map(z => <GeoJSON key={`${z.code}${z.code === choisie}`} data={z.contour} eventHandlers={{ click: () => onZone(z.code) }}
      style={{ color: z.code === choisie ? '#14181f' : '#0f7d8c', weight: z.code === choisie ? 3 : 1.5, fillColor: '#0f7d8c', fillOpacity: z.annoncees.length ? .12 : .32, dashArray: z.annoncees.length ? '5 5' : undefined }}>
      <Tooltip sticky>{nom(z.code)}{z.population ? ` · ${z.population.toLocaleString('fr-FR')} habitants` : ''}</Tooltip></GeoJSON>)}</Pane>
    {montrerStations && <Pane name="zones-stations" style={{ zIndex: 420 }}>{stations.map(s => s.point && <CircleMarker key={s.id} center={latlng(s.point)} radius={s.own ? 5 : 3.5}
      pathOptions={{ color: 'var(--c-paper)', weight: 1, fillColor: s.brandColor, fillOpacity: s.aRelever ? .35 : .9 }}><Tooltip>{s.name}<br />{s.brandName}{s.aRelever ? ' · position à relever' : ''}</Tooltip></CircleMarker>)}</Pane>}
  </>
}

export default function ZonesMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={18} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
