'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, Pane, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import type { BasemapId } from '@/lib/map-basemaps'
import { TYPES, type Mouvement, type TypeMouvement } from '@/lib/mouvements'
import type { Point, StationCarte } from '@/lib/stations-carte'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
/** Pastille avec un signe : plus grande que le rond d'une station, et lisible sans la couleur. Bord pointillé : pas encore dans le référentiel. */
export const pastille = (type: TypeMouvement, taille: number, prive = false) => `<svg viewBox="0 0 24 24" width="${taille}" height="${taille}" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="${TYPES[type].couleur}" stroke="#fff" stroke-width="2"${prive ? ' stroke-dasharray="3 2.5"' : ''}/><path d="${TYPES[type].signe}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const icone = (m: Mouvement, actif: boolean) => { const t = actif ? 34 : 25; return L.divIcon({ className: '', iconSize: [t, t], iconAnchor: [t / 2, t / 2], html: pastille(m.type, t, !m.station) }) }
type Props = { mouvements: Mouvement[]; stations: StationCarte[]; ouvert: string | null; choisie: string | null; cible: boolean; cadrage: number; brouillon: Point | null; mode: 'LIRE' | 'STATION' | 'POINT'; onMouvement: (id: string) => void; onStation: (s: StationCarte) => void; onPlacer: (p: Point) => void }

function Contenu({ mouvements, stations, ouvert, choisie, cible, cadrage, brouillon, mode, onMouvement, onStation, onPlacer }: Props) {
  const map = useMap(), vu = mouvements.find(m => m.id === ouvert)?.point ?? null, station = stations.find(s => s.id === choisie)?.point ?? null
  useMapEvents({ click: e => { if (mode === 'POINT') onPlacer([Math.round(e.latlng.lng * 1e6) / 1e6, Math.round(e.latlng.lat * 1e6) / 1e6]) } })
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    const points = mouvements.flatMap(m => m.point ? [latlng(m.point)] : [])
    map.fitBounds(cible && points.length ? L.latLngBounds(points) : TUNISIE, { padding: [50, 50], maxZoom: 13, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => { const p = brouillon ?? station ?? vu; if (p) map.setView(latlng(p), Math.max(14, map.getZoom()), { animate: false }) }, [brouillon?.join(), choisie, ouvert, map]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Pane name="mouvements-stations" style={{ zIndex: mode === 'STATION' ? 650 : 420 }}>{stations.map(s => s.point && <CircleMarker key={`${s.id}${mode}`} center={latlng(s.point)} radius={s.id === choisie ? 10 : mode === 'STATION' ? 6 : 4} bubblingMouseEvents={mode === 'POINT'}
      pathOptions={{ color: s.id === choisie ? 'var(--c-ink)' : 'var(--c-paper)', weight: s.id === choisie ? 3 : 1, fillColor: s.brandColor, fillOpacity: mode === 'STATION' ? .95 : .5 }} eventHandlers={{ click: () => { if (mode === 'STATION') onStation(s) } }}><Tooltip>{s.name}<br />{s.brandName}</Tooltip></CircleMarker>)}</Pane>
    <Pane name="mouvements" style={{ zIndex: 640 }}>
      {mouvements.map(m => m.point && <Marker key={m.id} position={latlng(m.point)} icon={icone(m, m.id === ouvert)} alt={`${TYPES[m.type].libelle} : ${m.nom}`} eventHandlers={{ click: () => { if (mode === 'LIRE') onMouvement(m.id) } }}><Tooltip>{TYPES[m.type].libelle}<br />{m.nom} · {m.enseigneNom}</Tooltip></Marker>)}
      {brouillon && <CircleMarker center={latlng(brouillon)} radius={9} interactive={false} pathOptions={{ color: 'var(--c-ink)', weight: 3, fillColor: 'var(--c-paper)', fillOpacity: .9 }} />}
    </Pane>
  </>
}

export default function MouvementsMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={19} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
