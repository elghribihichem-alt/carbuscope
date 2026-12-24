'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, Pane, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { ETATS, etatDe, type Demande } from '@/lib/demandes-terrain'
import type { BasemapId } from '@/lib/map-basemaps'
import type { Point } from '@/lib/stations-carte'
import { COULEUR_ETAT } from './outils'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
/** Losange : un terrain ne se confond jamais avec une station, ronde, ni avec une gare, carrée. */
const icone = (couleur: string) => L.divIcon({ className: '', iconSize: [18, 18], html: `<span style="display:block;width:16px;height:16px;transform:rotate(45deg);border-radius:3px;background:${couleur};border:2px solid #fff;box-shadow:0 0 0 1px #14181f"></span>` })
type Props = { demandes: Demande[]; cible: boolean; cadrage: number; brouillon: Point | null; placement: boolean; onDemande: (numero: string) => void; onPlacer: (p: Point) => void }

function Contenu({ demandes, cible, cadrage, brouillon, placement, onDemande, onPlacer }: Props) {
  const map = useMap()
  useMapEvents({ click: e => { if (placement) onPlacer([Math.round(e.latlng.lng * 1e6) / 1e6, Math.round(e.latlng.lat * 1e6) / 1e6]) } })
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    map.fitBounds(cible && demandes.length ? L.latLngBounds(demandes.map(d => latlng(d.point))) : TUNISIE, { padding: [50, 50], maxZoom: 13, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => { if (brouillon) map.setView(latlng(brouillon), Math.max(15, map.getZoom()), { animate: false }) }, [brouillon, map])
  return <Pane name="demandes" style={{ zIndex: 640 }}>
    {demandes.map(d => <Marker key={d.numero} position={latlng(d.point)} icon={icone(COULEUR_ETAT[etatDe(d)])} alt={`Terrain ${d.numero}`} eventHandlers={{ click: () => { if (!placement) onDemande(d.numero) } }}>
      <Tooltip>{d.lieu}<br />{d.numero} · {ETATS[etatDe(d)]}</Tooltip></Marker>)}
    {brouillon && <CircleMarker center={latlng(brouillon)} radius={9} interactive={false} pathOptions={{ color: 'var(--c-ink)', weight: 3, fillColor: 'var(--c-paper)', fillOpacity: .9 }} />}
  </Pane>
}

export default function DemandesMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={19} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
