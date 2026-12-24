'use client'

import * as L from 'leaflet'
import { brandMapColor, brandMapIconSource } from '@/components/shell/brand-logo'

const icons = new Map<string, L.DivIcon>()

/** Cache only known brand assets and visual states, never station or tenant data. */
export function stationLogoIcon(station: { brandSlug: string | null; status: string }, active: boolean, pinned = false) {
  const logo = brandMapIconSource(station.brandSlug)
  if (!logo) return null
  const closed = station.status === 'CLOSED'
  const key = `${station.brandSlug}:${active}:${pinned}:${closed}`
  let icon = icons.get(key)
  if (!icon) {
    icon = L.divIcon({
      className: 'bb-map-logo-marker',
      html: `<span style="--bb-pin-brand:${brandMapColor(station.brandSlug)}" class="bb-map-logo-pin bb-map-drop-pin${active ? ' is-active' : ''}${pinned ? ' is-selected' : ''}${closed ? ' is-closed' : ''}"><img src="${logo}" alt="" draggable="false"/></span>`,
      iconSize: [42, 46], iconAnchor: [21, 44], popupAnchor: [0, -40],
    })
    icons.set(key, icon)
  }
  return icon
}
