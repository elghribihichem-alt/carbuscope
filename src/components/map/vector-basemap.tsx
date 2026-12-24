'use client'

import { useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapStatusHostContext } from './map-status-host'
import { useMap } from 'react-leaflet'
import { useTheme } from 'next-themes'
import * as maplibre from 'maplibre-gl'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { Protocol } from 'pmtiles'
import 'maplibre-gl/dist/maplibre-gl.css'
import { vectorBasemapStyle, type BasemapManifest, type MapLanguage, type VectorMapTheme } from '@/lib/vector-basemap'
import { Button } from '@/components/ui/button'
import { ROAD_LAYER_IDS, roadMapLayers, tileRoadReferences, type RoadMapPresentation } from '@/lib/road-map'
import type { LeafletMouseEvent } from 'leaflet'

let protocolRegistered = false
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Protomaps'

export default function VectorBasemap({ language, theme, roads, onRoadSelect }: {
  language: MapLanguage; theme: VectorMapTheme; roads?: RoadMapPresentation; onRoadSelect?: (code: string) => void
}) {
  const map = useMap()
  const statusHost = useContext(MapStatusHostContext)
  const { resolvedTheme } = useTheme()
  const tone = theme === 'auto' ? resolvedTheme === 'dark' ? 'dark' : 'light' : theme
  const [revision, setRevision] = useState(0)
  const retry = useRef({ configuration: '', used: false })
  const key = `${language}:${tone}:${revision}`
  const [result, setResult] = useState<{ key: string; date?: string; error?: string; recovering?: boolean } | null>(null)
  const [renderer, setRenderer] = useState<maplibre.Map | null>(null)
  const overviewLoaded = useRef<maplibre.Map | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let layer: ReturnType<typeof maplibreGL> | null = null
    let attributed = false
    let failed = false
    let retryScheduled = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    const configuration = `${language}:${tone}`
    if (retry.current.configuration !== configuration) retry.current = { configuration, used: false }
    if (!protocolRegistered) {
      maplibre.setWorkerUrl('/maps/maplibre-gl-worker.mjs')
      maplibre.addProtocol('pmtiles', new Protocol().tile)
      protocolRegistered = true
    }
    fetch('/maps/basemap.json', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Le fond local doit être préparé sur ce serveur.')
      const manifest = await response.json() as BasemapManifest
      const archive = manifest.archives.find(item => item.id === 'tunisia')
      if (!archive) throw Error('Archive nationale indisponible.')
      if (controller.signal.aborted) return
      const options: Parameters<typeof maplibreGL>[0] & { padding: number } = {
        style: vectorBasemapStyle(window.location.origin, archive.file, language, tone),
        attributionControl: false, maxZoom: 22, padding: 0,
      }
      layer = maplibreGL(options)
      layer.addTo(map)
      map.attributionControl.addAttribution(attribution)
      attributed = true
      const renderer = layer.getMaplibreMap()
      setRenderer(renderer)
      renderer.on('error', event => {
        if (controller.signal.aborted || ('name' in event.error && event.error.name === 'AbortError')) return
        console.warn('[BLACK BARIL] Fond local', event.error?.message ?? 'Erreur de rendu cartographique')
        failed = true
        // Recreate the renderer once: failed glyph/tile requests can remain cached in it.
        // A second failure stays visible rather than causing an endless retry loop.
        if (!retry.current.used) {
          retry.current.used = true
          retryScheduled = true
          setResult({ key, recovering: true })
          retryTimer = setTimeout(() => {
            if (!controller.signal.aborted) setRevision(value => value + 1)
          }, 1500)
        } else if (!retryScheduled) {
          setResult({ key, error: 'Une ressource du fond local est indisponible. Réessayez ou choisissez un autre fond.' })
        }
      })
      renderer.once('idle', () => {
        if (!controller.signal.aborted && !failed) setResult({ key, date: archive.dataDate || manifest.sourceDate })
      })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : 'Fond local indisponible.' })
    })
    return () => {
      controller.abort()
      clearTimeout(retryTimer)
      if (layer && map.hasLayer(layer)) map.removeLayer(layer)
      if (attributed) map.attributionControl.removeAttribution(attribution)
    }
  }, [map, language, tone, key])

  useEffect(() => {
    if (!renderer) return
    const apply = () => {
      if (!renderer.getContainer().isConnected || !renderer.getLayer(ROAD_LAYER_IDS[0])) return
      if (roads?.enabled && roads.index && overviewLoaded.current !== renderer) {
        const source = renderer.getSource('road-network') as maplibre.GeoJSONSource
        source.setData('/maps/' + roads.index.geometryFile)
        overviewLoaded.current = renderer
      }
      for (const layer of roadMapLayers(roads, tone === 'dark')) {
        if (layer.type !== 'line' && layer.type !== 'symbol') continue
        renderer.setFilter(layer.id, layer.filter)
        renderer.setLayoutProperty(layer.id, 'visibility', layer.layout?.visibility ?? 'none')
        if (layer.type === 'symbol') renderer.setLayoutProperty(layer.id, 'text-field', layer.layout?.['text-field'])
        else renderer.setPaintProperty(layer.id, 'line-color', layer.paint?.['line-color'])
      }
    }
    const click = (event: LeafletMouseEvent) => {
      if (!roads?.enabled || !onRoadSelect || !renderer.getContainer().isConnected || !renderer.getLayer(ROAD_LAYER_IDS[1])) return
      const point = renderer.project([event.latlng.lng, event.latlng.lat])
      const features = renderer.queryRenderedFeatures([[point.x - 6, point.y - 6], [point.x + 6, point.y + 6]], {
        layers: [ROAD_LAYER_IDS[1], ROAD_LAYER_IDS[3], ROAD_LAYER_IDS[1] + '-detail', ROAD_LAYER_IDS[3] + '-detail'],
      })
      const codes = features.flatMap(feature => tileRoadReferences(feature.properties?.ref))
      const reference = codes.find(code => code === roads.selected) ?? codes.find(code => roads.references.includes(code))
      if (reference) onRoadSelect(reference)
    }
    apply()
    renderer.on('style.load', apply)
    renderer.on('load', apply)
    map.on('click', click)
    return () => { renderer.off('style.load', apply); renderer.off('load', apply); map.off('click', click) }
  }, [renderer, roads, tone, map, onRoadSelect])

  const current = result?.key === key ? result : null
  const status = <div role={current?.error ? 'alert' : 'status'} className={statusHost ? 'bb-map-inline-status bb-map-basemap-status' : 'absolute right-3 top-3 z-[450] max-w-64 rounded-md border bg-background/95 px-3 py-2 text-[11px] text-foreground shadow-sm'}>
    {current?.error ? <><p>{current.error}</p><Button size="sm" variant="outline" className="mt-2" onClick={() => { retry.current.used = false; setRevision(value => value + 1) }}>Réessayer</Button></>
      : current?.recovering ? 'Rétablissement du fond local…'
        : current?.date ? <>Fond local · {new Date(current.date).toLocaleDateString('fr-FR')} · {language.toUpperCase()}</> : 'Chargement du fond local…'}
  </div>
  return statusHost ? createPortal(status, statusHost) : status
}
