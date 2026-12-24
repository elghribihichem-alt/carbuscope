'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Pane, Polyline, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { couleurTrafic, NATURES, nombre, rangTranche, type AnalyseTrafic, type Point } from '@/lib/comptages-routiers'
import type { BasemapId } from '@/lib/map-basemaps'

export type Choix = { genre: 'comptage' | 'station'; id: string }
export type Couches = { comptages: boolean; hypotheses: boolean; stations: boolean }
type Props = {
  analyse: AnalyseTrafic
  couches: Couches
  /** Vrai quand un gouvernorat ou un axe est choisi : la carte se cadre dessus, sinon sur la Tunisie. */
  cible: boolean
  choix: Choix | null
  onChoix: (choix: Choix) => void
  cadrage: number
  placement: boolean
  onPlacer: (point: Point) => void
  brouillon: Point | null
  focus: Point | null
}
const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]]
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]

function Contenu({ analyse, couches, cible, choix, onChoix, cadrage, placement, onPlacer, brouillon, focus }: Props) {
  const map = useMap()
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  const { lignes, traces, stations } = analyse
  useEffect(() => {
    const points = cible ? [...lignes.map(l => l.comptage.point), ...stations.flatMap(s => s.point ? [s.point] : [])] : []
    map.fitBounds(points.length ? L.latLngBounds(points.map(latlng)) : TUNISIE, { padding: [28, 28], maxZoom: 13, animate: false })
    // Les filtres changent `cible` et les points ; une saisie enregistrée ne doit pas recadrer : le parent incrémente `cadrage`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  useEffect(() => { if (focus) map.setView(latlng(focus), Math.max(12, map.getZoom()), { animate: false }) }, [focus, map])
  useMapEvents({ click: e => { if (placement) onPlacer([Number(e.latlng.lng.toFixed(6)), Number(e.latlng.lat.toFixed(6))]) } })
  const options = { interactive: !placement, bubblingMouseEvents: false }

  return <>
    <Pane name="trafic-traces" style={{ zIndex: 410 }}>
      {traces.map(t => <Polyline key={t.id + placement} positions={t.geometrie.map(l => l.map(latlng))} interactive={!placement} pathOptions={{ color: 'var(--c-ink-muted)', weight: 3, opacity: .7 }}>
        <Tooltip sticky>{t.axe} · {t.nom}</Tooltip></Polyline>)}
    </Pane>
    {couches.stations && <Pane name="trafic-stations" style={{ zIndex: 420 }}>
      {stations.map(s => s.point && <CircleMarker key={s.id + placement} center={latlng(s.point)} radius={choix?.id === s.id ? 8 : s.own ? 5 : 3.5} {...options}
        pathOptions={{ color: choix?.id === s.id ? 'var(--c-ink)' : 'var(--c-paper)', weight: choix?.id === s.id ? 3 : 1, fillColor: s.brandColor, fillOpacity: s.aRelever ? .35 : .9 }}
        eventHandlers={{ click: () => onChoix({ genre: 'station', id: s.id }) }}><Tooltip>{s.name}<br />{s.brandName}{s.aRelever ? ' · position à relever' : ''}</Tooltip></CircleMarker>)}
    </Pane>}
    <Pane name="trafic-comptages" style={{ zIndex: 430 }}>
      {[...lignes].reverse().map(({ comptage: c }) => {
        const mesure = c.nature === 'COMPTAGE'
        if (mesure ? !couches.comptages : !couches.hypotheses) return null
        const couleur = couleurTrafic(c.vehicules), actif = choix?.id === c.id
        return <CircleMarker key={c.id + placement} center={latlng(c.point)} radius={9 + rangTranche(c.vehicules) * 2 + (actif ? 3 : 0)} {...options}
          pathOptions={{ color: mesure ? 'var(--c-ink)' : couleur, weight: actif ? 4 : mesure ? 1.5 : 3, dashArray: mesure ? undefined : '4 3', fillColor: mesure ? couleur : 'var(--c-paper)', fillOpacity: .92 }}
          eventHandlers={{ click: () => onChoix({ genre: 'comptage', id: c.id }) }}>
          <Tooltip>{c.axe} · {c.lieu}<br /><b>{nombre(c.vehicules)} véh./jour</b> · {NATURES[c.nature]} {c.annee}</Tooltip></CircleMarker>
      })}
    </Pane>
    {brouillon && <Pane name="trafic-saisie" style={{ zIndex: 460 }}><CircleMarker center={latlng(brouillon)} radius={9} interactive={false} pathOptions={{ color: 'var(--c-ink)', weight: 3, fillColor: 'var(--c-brown)', fillOpacity: 1 }} /></Pane>}
  </>
}

export default function TrafficMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={18} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
