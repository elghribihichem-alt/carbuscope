'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Pane, ScaleControl, Tooltip, useMap } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { libelleDistance } from '@/lib/proximite-stations'
import { direEnseignes, direLieu, type GroupeSerre } from '@/lib/stations-serrees'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const centre = (g: GroupeSerre): [number, number] => [g.stations.reduce((t, x) => t + x.station.lat, 0) / g.stations.length, g.stations.reduce((t, x) => t + x.station.lng, 0) / g.stations.length]
type Props = { groupes: GroupeSerre[]; ouvert: string | null; cadrage: string; onGroupe: (cle: string) => void }

function Contenu({ groupes, ouvert, cadrage, onGroupe }: Props) {
  const map = useMap()
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    map.fitBounds(cadrage && groupes.length ? L.latLngBounds(groupes.map(centre)) : TUNISIE, { padding: [40, 40], maxZoom: 13, animate: false })
    // Recadrer quand le territoire change, pas à chaque seuil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  return <Pane name="serrees" style={{ zIndex: 430 }}>{groupes.map(g => <CircleMarker key={`${g.cle}${g.cle === ouvert}`} center={centre(g)} radius={4 + g.stations.length * 2.2} eventHandlers={{ click: () => onGroupe(g.cle) }}
    pathOptions={{ color: g.cle === ouvert ? '#14181f' : '#fff', weight: g.cle === ouvert ? 3 : 1.5, fillColor: g.enseignes.length >= 3 ? '#9b2c2c' : '#0f7d8c', fillOpacity: .85 }}>
    <Tooltip>{direLieu(g)}<br />{g.stations.length} stations en {libelleDistance(g.etendueKm)} · {direEnseignes(g)}</Tooltip></CircleMarker>)}</Pane>
}

export default function SerreesMap(props: Props) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={18} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial="blackbaril" controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
