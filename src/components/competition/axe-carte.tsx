'use client'
import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMap } from 'react-leaflet'
import type { StationDTO } from '@/lib/types'
import 'leaflet/dist/leaflet.css'

type Ligne = [number, number][]
function Cadrage({ points }: { points: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    const f = requestAnimationFrame(() => { map.invalidateSize(); if (points.length > 1) map.fitBounds(points, { padding: [30, 30], maxZoom: 14, animate: false }); else if (points.length) map.setView(points[0], 13) })
    const o = new ResizeObserver(() => map.invalidateSize()); o.observe(map.getContainer())
    return () => { cancelAnimationFrame(f); o.disconnect() }
  }, [map, points])
  return null
}

/** Carte d'un axe : son tracé OSM (tous ses tronçons) et les stations qui lui sont rattachées. */
export default function AxeCarte({ code, stations, ancre }: { code: string; stations: StationDTO[]; ancre: string }) {
  const [lignes, setLignes] = useState<Ligne[] | null>(null), [erreur, setErreur] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    fetch(`/api/roads?code=${encodeURIComponent(code)}`, { signal: c.signal }).then(r => (r.ok ? r.json() : Promise.reject())).then((j: { roads?: { lignes: Ligne[] }[] }) => setLignes(j.roads?.flatMap(r => r.lignes) ?? [])).catch(() => { if (!c.signal.aborted) setErreur(true) })
    return () => c.abort()
  }, [code])
  const latlng = (l: Ligne) => l.map(([x, y]) => [y, x] as [number, number])
  // Cadrage sur les stations (le tracé entier d'une RN couvrirait tout le pays) ; tracé seul si aucune station.
  const points = stations.length ? stations.map(s => [s.lat, s.lng] as [number, number]) : (lignes ?? []).flatMap(latlng)
  const groupes = [...stations.reduce((m, s) => { const k = `${s.lat.toFixed(5)}|${s.lng.toFixed(5)}`; m.set(k, [...(m.get(k) ?? []), s]); return m }, new Map<string, StationDTO[]>()).values()]
  return <div className="bb-axe-carte">
    <MapContainer center={[34.5, 9.6]} zoom={7} scrollWheelZoom style={{ height: '100%', width: '100%' }} aria-label={`Carte de l’axe ${code}`}>
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}" attribution="Tuiles &copy; Esri · Axes &copy; contributeurs OpenStreetMap (ODbL)" maxZoom={16} />
      <Cadrage points={points} />
      {lignes?.map((l, i) => <Polyline key={i} positions={latlng(l)} pathOptions={{ color: '#0f7d8c', weight: 4, opacity: 0.75 }} />)}
      {groupes.map(g => { const s = g[0], ref = g.some(x => x.brandSlug === ancre); return <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={g.length > 1 ? 9 : ref ? 8 : 6} pathOptions={{ color: ref ? '#14181f' : '#fff', weight: ref ? 3 : 2, fillColor: s.brandColor, fillOpacity: 1 }}>
        {g.length > 1 ? <Tooltip permanent direction="center" className="bb-mini-map-compte">{g.length}</Tooltip> : <Tooltip direction="top">{s.brandName} · {s.name}</Tooltip>}</CircleMarker> })}
    </MapContainer>
    {erreur && <p className="bb-map-fallback" role="status">Tracé de l’axe indisponible · stations affichées</p>}
  </div>
}
