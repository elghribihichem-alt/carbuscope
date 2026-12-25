'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, Pane, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import type { BasemapId } from '@/lib/map-basemaps'
import { direEtat, etatDe, direType, REGISTRES, type PointTerrain, type Registre } from '@/lib/registre-terrain'
import type { Point, StationCarte } from '@/lib/stations-carte'
import { COULEUR_HUB, COULEURS, FORMES } from './outils'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
/** Vide : pas encore vu sur place. Le hub de l'enseigne est plus grand, et sarcelle. */
const icone = (registre: Registre, p: PointTerrain, actif: boolean) => { const etat = etatDe(p), hub = p.type === 'HUB', couleur = hub && etat === 'VU' ? COULEUR_HUB : COULEURS[registre][etat], t = (hub ? 27 : 21) + (actif ? 7 : 0); return L.divIcon({ className: '', iconSize: [t, t], iconAnchor: [t / 2, t * (registre === 'INFORMEL' ? .6 : .5)],
  html: `<svg viewBox="0 0 24 24" width="${t}" height="${t}"><path d="${FORMES[registre]}" fill="${etat === 'VU' ? couleur : '#fff'}" stroke="${couleur}" stroke-width="${actif ? 3.4 : 2.6}" stroke-linejoin="round"${etat === 'DISPARU' ? ' stroke-dasharray="4 3"' : ''}/></svg>` }) }
type Props = { registre: Registre; points: PointTerrain[]; stations: StationCarte[]; ouvert: string | null; cible: boolean; cadrage: number; brouillon: Point | null; placement: boolean; onPoint: (id: string) => void; onPlacer: (p: Point) => void }

function Contenu({ registre, points, stations, ouvert, cible, cadrage, brouillon, placement, onPoint, onPlacer }: Props) {
  const map = useMap(), choisi = points.find(p => p.id === ouvert)
  useMapEvents({ click: e => { if (placement) onPlacer([Math.round(e.latlng.lng * 1e6) / 1e6, Math.round(e.latlng.lat * 1e6) / 1e6]) } })
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    map.fitBounds(cible && points.length ? L.latLngBounds(points.map(p => latlng(p.point))) : TUNISIE, { padding: [50, 50], maxZoom: 13, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => { const p = brouillon ?? choisi?.point; if (p) map.setView(latlng(p), Math.max(14, map.getZoom()), { animate: false }) }, [brouillon, choisi?.id, map]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Pane name="registre-stations" style={{ zIndex: 420 }}>{stations.map(s => s.point && <CircleMarker key={s.id} center={latlng(s.point)} radius={s.own ? 6 : 4.5} bubblingMouseEvents={placement}
      pathOptions={{ color: 'var(--c-paper)', weight: 1, fillColor: s.brandColor, fillOpacity: s.aRelever ? .35 : .9 }}><Tooltip>{s.name}<br />{s.brandName}{s.aRelever ? ' · position à relever' : ''}</Tooltip></CircleMarker>)}</Pane>
    <Pane name="registre-points" style={{ zIndex: 640 }}>
      {points.map(p => <Marker key={p.id} position={latlng(p.point)} icon={icone(registre, p, p.id === ouvert)} alt={`${REGISTRES[registre].un} ${p.code}`} eventHandlers={{ click: () => { if (!placement) onPoint(p.id) } }}>
        <Tooltip>{p.repere}<br />{direType(registre, p.type)} · {direEtat(registre, etatDe(p)).libelle}</Tooltip></Marker>)}
      {brouillon && <CircleMarker center={latlng(brouillon)} radius={9} interactive={false} pathOptions={{ color: 'var(--c-ink)', weight: 3, fillColor: 'var(--c-paper)', fillOpacity: .9 }} />}
    </Pane>
  </>
}

export default function PointsMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={19} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
