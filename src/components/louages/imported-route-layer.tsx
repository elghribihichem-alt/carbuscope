'use client'
import { useEffect, useRef, useState } from 'react'
import { Polyline, Tooltip, useMap } from 'react-leaflet'
import pilot from '@/data/louages/kairouan-sousse.json'
import { inspectLouageGeometry, type LouageRouteGeometry } from '@/lib/louage-geometry'
import { PROVIDED_ROUTE_COLOR } from '@/lib/louage-map-colors'
import { RoutePlayback } from './route-playback'

export function ImportedRouteLayer({ visible, selected, frame, onSelect, restoreViewport, playbackOpen, onClosePlayback }: { visible: boolean; selected: boolean; frame: number; onSelect: () => void; restoreViewport: boolean; playbackOpen: boolean; onClosePlayback: () => void }) {
  const map = useMap()
  const lastFrame = useRef(restoreViewport ? frame : 0)
  const [result, setResult] = useState<{ data?: LouageRouteGeometry; error?: string } | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    fetch(pilot.file + '?v=' + pilot.sha256, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Le tracé fourni n’a pas pu être chargé.')
      const { collection, inspection } = inspectLouageGeometry(await response.json())
      if (inspection.features !== pilot.inspection.features || inspection.components !== pilot.inspection.components || Math.abs(inspection.geometryKm - pilot.inspection.geometryKm) > .000001) throw Error('Le tracé et son diagnostic ne correspondent plus. Import à actualiser.')
      return collection
    }).then(data => { if (!controller.signal.aborted) setResult({ data }) })
      .catch(error => { if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error.message : 'Tracé indisponible.' }) })
    return () => controller.abort()
  }, [visible, revision])
  useEffect(() => {
    if (!frame) { lastFrame.current = 0; return }
    if (!visible || lastFrame.current === frame) return
    lastFrame.current = frame
    const [west, south, east, north] = pilot.inspection.bounds
    const tick = requestAnimationFrame(() => {
      if (!map.getContainer().isConnected) return
      map.invalidateSize({ pan: false })
      map.fitBounds([[south, west], [north, east]], { padding: [60, 60], maxZoom: 12, animate: false })
    })
    return () => cancelAnimationFrame(tick)
  }, [map, frame, visible])
  if (!visible) return null
  if (!result?.data) return <div className="absolute left-[60px] top-12 z-[450] max-w-64 rounded border bg-background p-2 text-xs" role={result?.error ? 'alert' : 'status'}>
    {result?.error ? <>{result.error} <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Réessayer le tracé</button></> : 'Chargement du tracé Kairouan–Sousse…'}
  </div>
  return <>{result.data.features.flatMap((feature, index) => {
    const parts = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    return parts.map((part, partIndex) => <Polyline key={`${index}:${partIndex}`} className="bb-louage-imported-route"
      positions={part.map(point => [point[1], point[0]] as [number, number])}
      pathOptions={{ color: PROVIDED_ROUTE_COLOR, weight: selected ? 5 : 3.5, opacity: .9 }}
      eventHandlers={{ click: onSelect }}><Tooltip sticky>{pilot.name} · tronçon fourni<br />{pilot.realPathDeclaredOn ? 'Parcours réel déclaré · géométrie à raccorder' : 'Tracé fourni · géométrie à raccorder'}</Tooltip></Polyline>)
  })}{playbackOpen && <RoutePlayback collection={result.data} onClose={onClosePlayback} />}</>
}
