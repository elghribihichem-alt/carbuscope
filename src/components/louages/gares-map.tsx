'use client'

import { useEffect, useState } from 'react'
import { CircleMarker, GeoJSON, MapContainer, Marker, Pane, ScaleControl, Tooltip, useMap } from 'react-leaflet'
import type { FeatureCollection } from 'geojson'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { LECTURES, POSITIONS, type Lecture, type LigneGare } from '@/lib/gares-louages'
import type { BasemapId } from '@/lib/map-basemaps'
import type { Point, StationCarte } from '@/lib/stations-carte'
import { COULEUR_LECTURE } from './lectures'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
/** Carré : une gare ne se confond jamais avec une station, ronde. */
const icone = (lecture: Lecture, actif: boolean) => L.divIcon({
  className: '', iconSize: [actif ? 24 : 18, actif ? 24 : 18],
  html: `<span style="display:block;width:100%;height:100%;border-radius:4px;background:${COULEUR_LECTURE[lecture]};border:${actif ? 3 : 2}px ${lecture === 'NON_MESUREE' ? 'dashed' : 'solid'} var(--c-ink)"></span>`,
})
type Props = { lignes: LigneGare[]; stations: StationCarte[]; enseigne: string; couches: { stations: boolean; trace: boolean }; cible: boolean; gare: string | null; station: string | null; cadrage: number; onGare: (id: string) => void; onStation: (id: string) => void }

function Contenu({ lignes, stations, enseigne, couches, cible, gare, station, cadrage, onGare, onStation }: Props) {
  const map = useMap(), [trace, setTrace] = useState<FeatureCollection | null>(null), choisie = lignes.find(l => l.gare.id === gare)
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    map.fitBounds(cible && lignes.length ? L.latLngBounds(lignes.map(l => latlng(l.gare.point))) : TUNISIE, { padding: [40, 40], maxZoom: 13, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => { if (choisie) map.setView(latlng(choisie.gare.point), Math.max(15, map.getZoom()), { animate: false }) }, [choisie?.gare.id, map]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!couches.trace || trace) return
    const c = new AbortController()
    fetch('/maps/louages/kairsou.geojson', { signal: c.signal }).then(r => r.ok ? r.json() : null).then(setTrace).catch(() => {})
    return () => c.abort()
  }, [couches.trace, trace])
  return <>
    {couches.trace && trace && <Pane name="louages-trace" style={{ zIndex: 410 }}><GeoJSON data={trace} style={{ color: '#5f6b78', weight: 4, opacity: .75 }}><Tooltip sticky>Trajet Kairouan – Sousse · tracé partiel</Tooltip></GeoJSON></Pane>}
    {couches.stations && <Pane name="louages-stations" style={{ zIndex: 420 }}>
      {stations.map(s => s.point && <CircleMarker key={s.id} center={latlng(s.point)} radius={station === s.id ? 10 : s.own ? 6 : 4.5} bubblingMouseEvents={false}
        pathOptions={{ color: station === s.id ? 'var(--c-ink)' : 'var(--c-paper)', weight: station === s.id ? 3 : 1, fillColor: s.brandColor, fillOpacity: s.aRelever ? .35 : .9 }}
        eventHandlers={{ click: () => onStation(s.id) }}><Tooltip>{s.name}<br />{s.brandName}{s.aRelever ? ' · position à relever' : ''}</Tooltip></CircleMarker>)}
    </Pane>}
    <Pane name="louages-gares" style={{ zIndex: 640 }}>
      {lignes.map(l => <Marker key={l.gare.id} position={latlng(l.gare.point)} icon={icone(l.lecture, l.gare.id === gare)} alt={`Gare de louages ${l.gare.nom}`} eventHandlers={{ click: () => onGare(l.gare.id) }}>
        <Tooltip>Gare de louages · {l.gare.nom}<br />{l.lecture === 'NON_MESUREE' ? POSITIONS[l.gare.position] : LECTURES(enseigne)[l.lecture].libelle}</Tooltip></Marker>)}
    </Pane>
  </>
}

export default function GaresMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={18} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
