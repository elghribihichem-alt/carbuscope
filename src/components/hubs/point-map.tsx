'use client'
import { useEffect } from 'react'
import { divIcon, latLng, latLngBounds } from 'leaflet'
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { CERCLES_KM, type Evaluation, type FichePoint } from '@/lib/fiche-point-types'
import type { Candidat } from '@/lib/lot-points'

function Clic({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: e => onPick(Math.round(e.latlng.lat * 1e6) / 1e6, Math.round(e.latlng.lng * 1e6) / 1e6) })
  return null
}
function Cadre({ point, lot }: { point: { lat: number; lng: number } | null; lot: string }) {
  const map = useMap()
  useEffect(() => {
    const o = new ResizeObserver(() => map.invalidateSize({ pan: false })); o.observe(map.getContainer())
    return () => o.disconnect()
  }, [map])
  useEffect(() => { if (point) { map.invalidateSize({ pan: false }); map.fitBounds(latLng(point.lat, point.lng).toBounds(10_400), { animate: false }) } }, [map, point])
  useEffect(() => {
    if (!lot) return
    const b = latLngBounds(lot.split(';').map(x => x.split(',').map(Number) as [number, number]))
    if (b.isValid()) { map.invalidateSize({ pan: false }); map.fitBounds(b.pad(0.15), { animate: false, maxZoom: 13 }) }
  }, [map, lot])
  return null
}
const icone = (n: number, actif: boolean, couleur: string) => divIcon({ className: '', iconSize: [24, 24], iconAnchor: [12, 12],
  html: `<span style="display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:${actif ? '#14181f' : couleur};color:#fff;font:700 11px/1 system-ui;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.35)">${n}</span>` })
const COULEUR: Record<Evaluation['verdict'], string> = { FAVORABLE: '#1d6b45', A_ETUDIER: '#b26a12', DEFAVORABLE: '#9b2c2c', INSUFFISANT: '#6b7280' }

/** Carte du mode « Évaluer un point » : clic = point évalué ; cercles 1, 3, 5 km ; stations voisines ; candidats d'un lot numérotés. */
export default function PointMap({ point, fiche, onPick, candidats = [], choisi, onChoisir, libelle = 'Point évalué' }: {
  point: { lat: number; lng: number } | null; fiche: FichePoint | null; onPick?: (lat: number, lng: number) => void; libelle?: string
  candidats?: Candidat[]; choisi?: number | null; onChoisir?: (id: number) => void
}) {
  const lot = candidats.map(c => `${c.lat},${c.lng}`).join(';')
  return <MapContainer center={[34.6, 9.7]} zoom={7} className="h-full w-full" style={onPick && { cursor: 'crosshair' }} aria-label={onPick ? 'Carte : cliquez pour choisir le point à évaluer' : `Carte : ${libelle}`}>
    <BasemapLayers controls={false} />
    {onPick && <Clic onPick={onPick} />}
    <Cadre point={point} lot={lot} />
    {point && CERCLES_KM.map(k => <Circle key={k} center={[point.lat, point.lng]} radius={k * 1000} pathOptions={{ color: '#0f7d8c', weight: 1.6, opacity: 0.9, dashArray: '6 5', fill: k === 1, fillOpacity: 0.06 }} interactive={false} />)}
    {fiche?.traces.map(t => <Polyline key={t.code} positions={t.lignes.map(l => l.map(([x, y]) => [y, x] as [number, number]))} pathOptions={{ color: t.famille === 'A' ? '#7a3fb0' : t.famille === 'RN' || t.famille === 'X' ? '#d9734e' : '#5f7d95', weight: t.famille === 'A' ? 5 : 4, opacity: 0.85 }}><Tooltip sticky>{t.code}</Tooltip></Polyline>)}
    {fiche?.voisines.map((v, i) => <CircleMarker key={i} center={[v.lat, v.lng]} radius={v.propre ? 7 : 5} pathOptions={{ color: v.propre ? '#14181f' : '#ffffff', weight: v.propre ? 2.5 : 1.5, fillColor: v.couleur, fillOpacity: 1 }}><Tooltip direction="top">{v.enseigne} · {v.nom} · {v.distanceKm.toLocaleString('fr-FR')} km</Tooltip></CircleMarker>)}
    {candidats.map(c => <Marker key={c.id} position={[c.lat, c.lng]} icon={icone(c.id, c.id === choisi, c.hub?.evaluation ? COULEUR[c.hub.evaluation.verdict] : '#0f7d8c')} zIndexOffset={c.id === choisi ? 1000 : 500} eventHandlers={{ click: () => onChoisir?.(c.id) }}><Tooltip direction="top" offset={[0, -10]}>{c.id}. {c.nom}{c.hub?.evaluation ? ` · score ${c.hub.evaluation.score ?? '—'}` : ''}</Tooltip></Marker>)}
    {point && !candidats.some(c => c.id === choisi) && <CircleMarker center={[point.lat, point.lng]} radius={8} pathOptions={{ color: '#ffffff', weight: 2.5, fillColor: '#0f7d8c', fillOpacity: 1 }}><Tooltip permanent direction="right" offset={[10, 0]}>{libelle}</Tooltip></CircleMarker>}
  </MapContainer>
}
