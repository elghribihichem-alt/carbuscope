'use client'
import {CartographicControls,type CartographicControlProps} from '@/components/map/cartographic-controls'
import { useEffect, useRef, useState } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import { PanelLeftClose, PanelLeftOpen, Maximize2 } from 'lucide-react'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import styles from './louages.module.css'

export function LouageMapToolbar({ statusRef, basemap, onBasemap, levels, onLevels, filtersOpen, onToggleFilters, fullScreen, onToggleFullscreen }: CartographicControlProps & {
  statusRef: (node: HTMLDivElement | null) => void; basemap: BasemapId; filtersOpen: boolean; onToggleFilters: () => void; fullScreen: boolean; onToggleFullscreen: () => void
}) {
  const map = useMap()
  const root = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  useEffect(() => {
    if (root.current) { L.DomEvent.disableClickPropagation(root.current); L.DomEvent.disableScrollPropagation(root.current) }
  }, [])
  return <div ref={root} className={styles.mapTopbar} role="toolbar" aria-label="Commandes de la carte des louages">
    <button type="button" aria-label="Zoomer sur la carte des louages" disabled={zoom >= map.getMaxZoom()} onClick={() => map.zoomIn()}>+</button>
    <button type="button" aria-label="Dézoomer sur la carte des louages" disabled={zoom <= map.getMinZoom()} onClick={() => map.zoomOut()}>−</button>
    <CartographicControls inline basemap={basemap} onBasemap={onBasemap} levels={levels} onLevels={onLevels}/>
    <div ref={statusRef} className={styles.mapStatuses}>
      {basemap !== 'blackbaril' && <span>{BASEMAPS[basemap].label} · fond en ligne</span>}
    </div>
    <button type="button" aria-label={filtersOpen ? 'Masquer les filtres de la carte' : 'Afficher les filtres de la carte'} onClick={onToggleFilters}>{filtersOpen ? <PanelLeftClose /> : <PanelLeftOpen />}</button>
    {!fullScreen && <button type="button" aria-label="Plein écran de la carte" onClick={onToggleFullscreen}><Maximize2 /></button>}
  </div>
}
