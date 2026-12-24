'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMap } from 'react-leaflet'
import * as L from 'leaflet'
import { CarFront, Pause, Play, RotateCcw, X } from 'lucide-react'
import { buildPlaybackPlan, reversePlaybackPlan, samplePlayback, turnPlaybackBearing, type PlaybackPlan } from '@/lib/louage-playback'
import type { LouageRouteGeometry } from '@/lib/louage-geometry'
import { LOUAGE_STATIONS } from '@/lib/louage-reference'
import pilot from '@/data/louages/kairouan-sousse.json'
import styles from './route-playback.module.css'

const VEHICLE = '<div class="bb-route-car-halo"></div><div class="bb-route-car-heading"><svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path d="M12 14 15 5h18l3 9v23a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5Z" fill="#123b53" stroke="#fff" stroke-width="2"/><path d="m17 11-2 9h18l-2-9Z" fill="#8be3e1"/><path d="M16 31h16l-1 6H17Z" fill="#7dc2ce"/><rect x="10" y="20" width="3" height="7" rx="1" fill="#fff"/><rect x="35" y="20" width="3" height="7" rx="1" fill="#fff"/><path d="M17 6h5m4 0h5" stroke="#ffd98a" stroke-width="3" stroke-linecap="round"/><path d="M16 39h5m6 0h5" stroke="#ef705d" stroke-width="2"/></svg></div>'
const number = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

export function RoutePlayback({ collection, onClose }: { collection: LouageRouteGeometry; onClose: () => void }) {
  const result = useMemo(() => {
    try {
      const sousse = LOUAGE_STATIONS.find(station => station.id === pilot.destinationStationId)!
      const kairouan = LOUAGE_STATIONS.find(station => station.id === pilot.originStationId)!
      return { plan: buildPlaybackPlan(collection, [sousse.lng, sousse.lat], [kairouan.lng, kairouan.lat]) }
    } catch (error) { return { error: error instanceof Error ? error.message : 'Animation indisponible.' } }
  }, [collection])
  return result.plan ? <PlaybackControls basePlan={result.plan} onClose={onClose} /> : <div className={styles.panel} role="alert">{result.error}<button type="button" aria-label="Fermer l’animation" onClick={onClose}><X size={16} /></button></div>
}

function PlaybackControls({ basePlan, onClose }: { basePlan: PlaybackPlan; onClose: () => void }) {
  const map = useMap()
  const [direction, setDirection] = useState<'forward' | 'reverse'>('forward')
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [follow, setFollow] = useState(true)
  const plan = useMemo(() => direction === 'forward' ? basePlan : reversePlaybackPlan(basePlan), [direction, basePlan])
  const [snapshot, setSnapshot] = useState(() => samplePlayback(basePlan, 0))
  const elapsed = useRef(0), marker = useRef<L.Marker | null>(null), heading = useRef(0)
  const lastFollow = useRef(0), panel = useRef<HTMLDivElement>(null), lastUi = useRef(0)
  const routeName = direction === 'forward' ? 'Sousse → Kairouan' : 'Kairouan → Sousse'

  const update = useCallback((time: number, publish = false) => {
    const sample = samplePlayback(plan, time), vehicle = marker.current
    if (vehicle) {
      vehicle.setOpacity(sample.position ? 1 : 0)
      if (sample.position) {
        const point = L.latLng(sample.position[1], sample.position[0])
        vehicle.setLatLng(point)
        heading.current = turnPlaybackBearing(heading.current, sample.bearing)
        const glyph = vehicle.getElement()?.querySelector<HTMLElement>('.bb-route-car-heading')
        if (glyph) glyph.style.transform = `rotate(${heading.current}deg)`
        if (follow && performance.now() - lastFollow.current > 700) {
          const pixel = map.latLngToContainerPoint(point), size = map.getSize()
          const bottom = Math.min(size.y * .4, (panel.current?.offsetHeight ?? 160) + 75)
          if (pixel.x < size.x * .2 || pixel.x > size.x * .8 || pixel.y < 100 || pixel.y > size.y - bottom) {
            map.panTo(point, { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches, duration: .5 })
            lastFollow.current = performance.now()
          }
        }
      } else vehicle.closeTooltip()
    }
    if (publish || performance.now() - lastUi.current >= 120) { setSnapshot(sample); lastUi.current = performance.now() }
    return sample
  }, [plan, map, follow])

  useEffect(() => {
    const start = samplePlayback(plan, elapsed.current).position ?? plan.steps[0].from
    const vehicle = L.marker([start[1], start[0]], { icon: L.divIcon({ className: `${styles.carMarker} bb-louage-car-marker`, html: VEHICLE, iconSize: [48,48], iconAnchor: [24,24] }), zIndexOffset: 2500, keyboard: false, interactive: false }).addTo(map)
    marker.current = vehicle
    const glyph = vehicle.getElement()?.querySelector<HTMLElement>('.bb-route-car-heading')
    heading.current = samplePlayback(plan, elapsed.current).bearing
    if (glyph) glyph.style.transform = `rotate(${heading.current}deg)`
    vehicle.getElement()?.setAttribute('aria-label', 'Véhicule de simulation')
    map.setView([start[1], start[0]], Math.max(11, map.getZoom()), { animate: false })
    return () => { vehicle.remove(); marker.current = null }
  }, [map, plan])

  useEffect(() => {
    if (!playing) return
    let request = 0, previous = performance.now(), disposed = false
    const tick = (now: number) => {
      if (disposed) return
      // Tab suspension cannot jump the vehicle to the end on the next frame.
      elapsed.current = Math.min(plan.duration, elapsed.current + Math.min(.1, Math.max(0, (now - previous) / 1000)) * speed)
      previous = now
      const sample = update(elapsed.current)
      if (sample.finished) { update(plan.duration, true); setPlaying(false); return }
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => { disposed = true; cancelAnimationFrame(request) }
  }, [playing, plan, speed, update])

  useEffect(() => {
    const visibility = () => { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  useEffect(() => {
    if (panel.current) { L.DomEvent.disableClickPropagation(panel.current); L.DomEvent.disableScrollPropagation(panel.current) }
  }, [])

  const seek = (fraction: number) => { elapsed.current = Math.max(0, Math.min(plan.duration, fraction * plan.duration)); update(elapsed.current, true); if (elapsed.current === plan.duration) setPlaying(false) }
  const changeDirection = (value: 'forward' | 'reverse') => {
    elapsed.current = 0; setPlaying(false); setDirection(value)
    setSnapshot(samplePlayback(value === 'forward' ? basePlan : reversePlaybackPlan(basePlan), 0))
  }
  const restart = () => { elapsed.current = 0; setPlaying(false); update(0, true); const start = plan.steps[0].from; map.setView([start[1], start[0]], Math.max(11, map.getZoom()), { animate: false }) }
  return <div ref={panel} className={styles.panel} role="region" aria-label="Animation du trajet Sousse–Kairouan" data-playback-state={snapshot.finished ? 'finished' : playing ? 'playing' : 'paused'} data-progress={snapshot.progress.toFixed(5)} data-gap={snapshot.gap}>
    <header><span className={styles.icon}><CarFront size={18} /></span><div><p>LECTURE ANIMÉE · GEOJSON FOURNI</p><h3>{routeName}</h3></div><button type="button" className={styles.close} aria-label="Fermer l’animation" onClick={onClose}><X size={16} /></button></header>
    <div className={styles.timeline}><label htmlFor="louage-playback-position">Avancement <strong>{Math.round(snapshot.progress * 100)} %</strong></label><input id="louage-playback-position" aria-label="Avancement de l’animation" type="range" min="0" max="1000" value={Math.round(snapshot.progress * 1000)} onChange={event => seek(Number(event.target.value) / 1000)} /><span>{number(snapshot.sourceMetres / 1000)} / {number(plan.sourceMetres / 1000)} km de portions parcourues</span></div>
    <div className={styles.controls}>
      <button type="button" className={styles.play} aria-label={playing ? 'Mettre l’animation en pause' : snapshot.finished ? 'Rejouer l’animation' : 'Lire l’animation'} onClick={() => { if (playing) update(elapsed.current, true); else if (snapshot.finished) { elapsed.current = 0; update(0, true) } setPlaying(value => !value) }}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Pause' : snapshot.finished ? 'Rejouer' : 'Lire'}</button>
      <button type="button" className={styles.reset} aria-label="Revenir au départ de l’animation" onClick={restart}><RotateCcw size={15} /></button>
      <label>Vitesse<select aria-label="Vitesse de lecture" value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value="0.5">×0,5</option><option value="1">×1</option><option value="2">×2</option><option value="4">×4</option></select></label>
      <label>Sens<select aria-label="Sens de l’animation" value={direction} onChange={event => changeDirection(event.target.value as 'forward' | 'reverse')}><option value="forward">Sousse → Kairouan</option><option value="reverse">Kairouan → Sousse</option></select></label>
    </div>
    <div className={styles.status}><span role="status">{snapshot.finished ? 'Fin de la lecture du tracé' : snapshot.gap ? 'Coupure géométrique · véhicule masqué' : playing ? 'Véhicule en mouvement sur le tracé' : 'Lecture en pause'}</span><label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} />Suivre la voiture</label></div>
    <p className={styles.note}>Lecture visuelle avec {plan.gaps} coupures signalées. Vitesse et sens illustratifs ; aucune durée réelle ni autorisation de circulation déduite.</p>
  </div>
}
