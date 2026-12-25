'use client'

import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, Pane, Polyline, ScaleControl, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { brandMapIconSource } from '@/components/shell/brand-logo'
import { affichesActuelles, direConstat, stationsAutour, type Orientation, type Panneau } from '@/lib/affichage'
import { couleurEnseigne } from '@/lib/enseigne-couleurs'
import type { BasemapId } from '@/lib/map-basemaps'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import { distance, type Point, type StationCarte } from '@/lib/stations-carte'

const TUNISIE: [[number, number], [number, number]] = [[30.2, 7.5], [37.45, 11.6]], ANGLES: Record<Orientation, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SO: 225, O: 270, NO: 315 }
const latlng = ([lng, lat]: Point): [number, number] => [lat, lng]
export const COULEUR_PANNEAU = '#22303c'
/** Un panneau sur ses pieds. La planche prend la couleur de l'enseigne vue dessus ; blanche, personne ne l'a encore regardée. Une flèche par orientation relevée. */
export function dessin(p: Pick<Panneau, 'origine'> & { faces: { orientation: Orientation | null }[] }, vus: string[], taille: number, retenu?: boolean) {
  const marque = vus.find(v => Object.hasOwn(NETWORK_BRANDS, v)), fond = retenu !== undefined ? retenu ? 'var(--c-brown)' : '#fff' : marque ? couleurEnseigne(marque) : vus.length ? '#aab3bb' : '#fff'
  return `<svg viewBox="0 0 32 32" width="${taille}" height="${taille}" aria-hidden="true">${p.faces.map(f => f.orientation ? `<path d="M16 1l3 4h-6z" fill="${COULEUR_PANNEAU}" transform="rotate(${ANGLES[f.orientation]} 16 16)"/>` : '').join('')}<path d="M12 19v7M20 19v7" stroke="${COULEUR_PANNEAU}" stroke-width="2"/><rect x="6" y="9" width="20" height="11" rx="1" fill="${fond}" stroke="${COULEUR_PANNEAU}" stroke-width="2"${p.origine === 'PRIVE' ? ' stroke-dasharray="3.5 2"' : ''}/></svg>`
}
const icone = (p: Panneau, actif: boolean, retenu?: boolean) => { const t = actif ? 42 : 27; return L.divIcon({ className: '', iconSize: [t, t], iconAnchor: [t / 2, t / 2], html: dessin(p, affichesActuelles(p).map(c => c.vu), t, retenu) }) }
const logo = (s: StationCarte) => L.divIcon({ className: '', iconSize: [s.own ? 34 : 24, s.own ? 34 : 24], html: `<span style="position:relative;display:block;width:100%;height:100%;box-sizing:border-box;padding:3px;background:#fff;border:${s.own ? 2 : 1.5}px solid ${s.own ? 'var(--c-brown)' : COULEUR_PANNEAU};border-radius:6px"><img src="${brandMapIconSource(s.brandSlug) ?? ''}" alt="" style="position:absolute;inset:3px;width:calc(100% - 6px);height:calc(100% - 6px);object-fit:contain"/></span>` })
/** Dans une campagne : les faces retenues, le trajet du conducteur, et les stations qu'il rencontre avec leur logo. */
export type VueCampagne = { retenus: Set<string>; trajets: { points: Point[]; sur: boolean }[]; rencontrees: StationCarte[] }
type Props = { panneaux: Panneau[]; stations: StationCarte[]; ouvert: string | null; cible: boolean; cadrage: number; brouillon: Point | null; placement: boolean; onPanneau: (id: string) => void; onPlacer: (p: Point) => void; campagne?: VueCampagne }

function Contenu({ panneaux, stations, ouvert, cible, cadrage, brouillon, placement, onPanneau, onPlacer, campagne }: Props) {
  const map = useMap(), choisi = panneaux.find(p => p.id === ouvert), autour = choisi && !placement && !campagne ? stationsAutour(choisi, stations) : null, traits = autour ? [autour.notre, autour.concurrent].flatMap(x => x ?? []) : []
  useMapEvents({ click: e => { if (placement) onPlacer([Math.round(e.latlng.lng * 1e6) / 1e6, Math.round(e.latlng.lat * 1e6) / 1e6]) } })
  useEffect(() => {
    const observateur = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    observateur.observe(map.getContainer())
    return () => observateur.disconnect()
  }, [map])
  useEffect(() => {
    map.fitBounds(cible && panneaux.length ? L.latLngBounds(panneaux.map(p => latlng(p.point))) : TUNISIE, { padding: [50, 50], maxZoom: 13, animate: false })
    // Seul le parent décide de recadrer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage, map])
  // Le panneau choisi, avec notre station et le concurrent les plus proches quand ils tiennent dans la même vue.
  useEffect(() => {
    if (brouillon) map.setView(latlng(brouillon), Math.max(15, map.getZoom()), { animate: false })
    else if (choisi) map.fitBounds(L.latLngBounds([latlng(choisi.point), ...traits.filter(x => x.km <= 3).map(x => latlng(x.station.point!)), ...(campagne?.trajets.flatMap(t => t.points.map(latlng)) ?? [])]), { padding: [60, 60], maxZoom: 16, animate: false })
  }, [brouillon?.join(), choisi?.id, campagne?.trajets.map(t => t.points.length).join(), map]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Pane name="affichage-stations" style={{ zIndex: 420 }}>{stations.map(s => s.point && <CircleMarker key={s.id} center={latlng(s.point)} radius={s.own ? 6 : 4.5} bubblingMouseEvents={placement}
      pathOptions={{ color: 'var(--c-paper)', weight: 1, fillColor: s.brandColor, fillOpacity: s.aRelever ? .35 : .9 }}><Tooltip>{s.name}<br />{s.brandName}{s.aRelever ? ' · position à relever' : ''}</Tooltip></CircleMarker>)}</Pane>
    <Pane name="affichage-traits" style={{ zIndex: 430 }}>{choisi && traits.map(x => <Polyline key={x.station.id} positions={[latlng(choisi.point), latlng(x.station.point!)]} interactive={false} pathOptions={{ color: x.station.brandColor, weight: 3, dashArray: '2 7' }} />)}</Pane>
    {campagne && <Pane name="affichage-trajets" style={{ zIndex: 430 }}>{campagne.trajets.map((t, i) => <Polyline key={`${choisi?.id}${i}${t.points.length}`} positions={t.points.map(latlng)} interactive={false} pathOptions={{ color: 'var(--c-terra)', weight: 5, opacity: .85, dashArray: t.sur ? undefined : '2 9' }} />)}</Pane>}
    {campagne && <Pane name="affichage-logos" style={{ zIndex: 630 }}>{campagne.rencontrees.map(s => s.point && brandMapIconSource(s.brandSlug) && <Marker key={s.id} position={latlng(s.point)} icon={logo(s)} alt={`${s.brandName} ${s.name}`}><Tooltip>{s.name}<br />{s.brandName}</Tooltip></Marker>)}</Pane>}
    <Pane name="affichage-panneaux" style={{ zIndex: 640 }}>
      {panneaux.map(p => <Marker key={p.id} position={latlng(p.point)} icon={icone(p, p.id === ouvert, campagne?.retenus.has(p.id))} alt={`Panneau ${p.code}`} zIndexOffset={p.id === ouvert ? 1000 : 0} eventHandlers={{ click: () => { if (!placement) onPanneau(p.id) } }}>
        <Tooltip>{p.code}{p.regie ? ` · ${p.regie}` : ''}{affichesActuelles(p).map(c => <span key={c.id}><br />Vu : {direConstat(c)}</span>)}</Tooltip></Marker>)}
      {brouillon && <CircleMarker center={latlng(brouillon)} radius={9} interactive={false} pathOptions={{ color: 'var(--c-ink)', weight: 3, fillColor: 'var(--c-paper)', fillOpacity: .9 }} />}
    </Pane>
    {choisi && traits.filter(x => x.km <= 3).map(x => <Marker key={`d${x.station.id}`} position={[(choisi.point[1] + x.station.point![1]) / 2, (choisi.point[0] + x.station.point![0]) / 2]} interactive={false} icon={L.divIcon({ className: '', iconSize: [64, 20], html: `<span style="display:block;text-align:center;font:600 11px/18px var(--font-sans, sans-serif);background:var(--card);color:var(--foreground);border:1px solid var(--border);border-radius:9px">${distance(x.km)}</span>` })} />)}
  </>
}

export default function PanneauxMap({ fond, ...props }: Props & { fond: BasemapId }) {
  return <MapContainer bounds={TUNISIE} minZoom={6} maxZoom={19} maxBounds={[[29.6, 6.6], [38.1, 12.8]]} maxBoundsViscosity={1}>
    <BasemapLayers initial={fond} controls={false} language="fr" vectorTheme="auto" />
    <Contenu {...props} />
    <ScaleControl position="bottomleft" imperial={false} />
  </MapContainer>
}
