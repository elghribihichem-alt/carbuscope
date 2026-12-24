'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import * as L from 'leaflet'
import { TileLayer, useMap } from 'react-leaflet'
import { AdministrativeLayers } from './administrative-layers'
import { BASEMAPS, type BasemapId, type AdministrativeLevel, type BoundaryStyle } from '@/lib/map-basemaps'
import type { MapLanguage, VectorMapTheme } from '@/lib/vector-basemap'
import type { RoadMapPresentation } from '@/lib/road-map'

const VectorBasemap = dynamic(() => import('./vector-basemap'), { ssr: false })

export { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'

/** External controls can change tiles while keeping the same map and overlays. */
export function BasemapLayers({ initial = 'osm', onChange, controls = true, administrativeLevel, districtStyle, language = 'fr', vectorTheme = 'auto', roads, onRoadSelect }: {
  initial?: BasemapId
  onChange?: (value: BasemapId) => void
  controls?: boolean
  administrativeLevel?: AdministrativeLevel
  districtStyle?: BoundaryStyle
  language?: MapLanguage
  vectorTheme?: VectorMapTheme
  roads?: RoadMapPresentation
  onRoadSelect?: (code: string) => void
}) {
  const map = useMap()
  const [selection, setSelection] = useState<BasemapId>(initial)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [administrativeHost, setAdministrativeHost] = useState<HTMLElement | null>(null)
  const [failedBase, setFailedBase] = useState<BasemapId | null>(null)
  const base = onChange || !controls ? initial : selection
  const failed = failedBase === base
  const source = BASEMAPS[base]

  useEffect(() => {
    if (!controls) return
    const control = new L.Control({ position: 'topright' })
    control.onAdd = () => {
      const element = L.DomUtil.create('div', 'bb-cartographic-control-row')
      element.style.marginRight = '44px'
      element.style.display = 'flex'
      element.style.alignItems = 'flex-start'
      element.style.gap = '8px'
      element.setAttribute('role', 'toolbar')
      element.setAttribute('aria-label', 'Fond et limites de la carte')
      const baseHost = L.DomUtil.create('div', 'bb-basemap-control', element)
      const limitsHost = L.DomUtil.create('div', 'bb-administrative-control', element)
      L.DomEvent.disableClickPropagation(element)
      L.DomEvent.disableScrollPropagation(element)
      setHost(baseHost)
      setAdministrativeHost(limitsHost)
      return element
    }
    control.addTo(map)
    return () => { control.remove(); setHost(null); setAdministrativeHost(null) }
  }, [map, controls])

  return <>
    <AdministrativeLayers level={administrativeLevel} showControl={controls} controlHost={controls ? administrativeHost : undefined} districtStyle={districtStyle} />
    {base === 'blackbaril' ? <VectorBasemap language={language} theme={vectorTheme} roads={roads} onRoadSelect={onRoadSelect} /> : <TileLayer key={base} url={source.url} attribution={source.attribution}
      maxNativeZoom={source.maxNativeZoom} maxZoom={22} noWrap
      eventHandlers={{ tileerror: () => setFailedBase(base) }} />}
    {source.reference && <TileLayer key={base + '-labels'} url={source.reference}
      maxNativeZoom={source.maxNativeZoom} maxZoom={22} zIndex={250} noWrap />}
    {!controls && failed && <p role="status" className="absolute right-3 top-16 z-[450] max-w-64 rounded-md border bg-background/95 px-3 py-2 text-xs text-foreground shadow-sm">Tuiles indisponibles. Choisissez un autre fond de carte dans la barre supérieure.</p>}
    {host && createPortal(<div style={{ background: 'var(--background, white)', color: 'var(--foreground, #123b53)', border: '1px solid var(--border, #ccd5dc)', borderRadius: 8, padding: '7px 10px', boxShadow: '0 2px 8px #0002', maxWidth: 245 }}>
      <label style={{ display: 'flex', gap: 5, flexDirection: 'column', fontSize: 11 }}>Fond de carte
        <select aria-label="Fond de carte" value={base}
          onChange={event => { const value = event.target.value as BasemapId; setSelection(value); onChange?.(value); setFailedBase(null) }}
          style={{ background: 'var(--background, white)', color: 'inherit', fontSize: 12, padding: '5px 6px', border: '1px solid var(--border, #ccd5dc)', borderRadius: 5, maxWidth: '100%' }}>
          {(['osm', 'topo', 'clair', 'noir', ...(initial === 'street' ? ['street'] : [])] as BasemapId[]).map(id => <option key={id} value={id}>{BASEMAPS[id].label}</option>)}
        </select>
      </label>
      {failed && <small role="status">Tuiles indisponibles. Choisissez un autre fond.</small>}
    </div>, host)}
  </>
}
