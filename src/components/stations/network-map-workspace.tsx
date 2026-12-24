'use client'

import { nomGouvStation } from '@/lib/territoire/station'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {NetworkFullscreenContext} from './network-fullscreen'
import { CheckSquare, ChevronLeft, Layers, Radius, X } from 'lucide-react'
import { TunisiaMap } from '@/components/map/tunisia-map'
import { BrandLogo, brandMapColor } from '@/components/shell/brand-logo'
import { Button } from '@/components/ui/button'
import { haversineKm } from '@/lib/geo'
import { positionPrecise } from '@/lib/proximite-stations'
import type { StationDTO } from '@/lib/types'
import { useAppStore } from '@/store/app-store'

type Props = {
  stations: StationDTO[]
  ownBrandSlug: string
  focusCode: string | null
  selected: StationDTO[]
  onToggleSelection: (station: StationDTO) => void
  onSelectMany: (stations: StationDTO[]) => void
  onDetail: (id: string) => void
  analysisRadiusKm?: number
  onAnalysisRadiusChange?: (radius: number) => void
}

export function NetworkMapWorkspace(p: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [panelOpen,setPanelOpen] = useState(true)
  const {fullScreen}=useContext(NetworkFullscreenContext)
  const [activeCode,setActiveCode] = useState<string|null>(null)
  const [internalRadiusKm,setInternalRadiusKm] = useState(2)
  const radiusKm = p.analysisRadiusKm ?? internalRadiusKm
  const setRadiusKm = (value: number) => { setInternalRadiusKm(value); p.onAnalysisRadiusChange?.(value) }
  const [showRadius,setShowRadius] = useState(true)
  const [showLinks,setShowLinks] = useState(true)
  const [animateLinks,setAnimateLinks] = useState(true)
  const [height,setHeight] = useState(580)
  const clearFocus = useAppStore(s=>s.setFocusStation)
  const handleSelect = useCallback((station:StationDTO|null)=>{setActiveCode(station?.code??null);clearFocus(null)},[clearFocus])
  const active = p.stations.find(s=>s.code===activeCode) ?? null
  const nearby = useMemo(()=>active&&positionPrecise(active) ? p.stations.filter(positionPrecise).map(station=>({station,distance:haversineKm(active.lat,active.lng,station.lat,station.lng)})).filter(row=>row.distance<=radiusKm).sort((a,b)=>a.distance-b.distance) : [],[active,p.stations,radiusKm])
  const brands = useMemo(()=>Array.from(new Map(p.stations.map(s=>[s.brandSlug,{slug:s.brandSlug,name:s.brandName,color:brandMapColor(s.brandSlug)}])).values()),[p.stations])
  const selectedCodes = useMemo(()=>p.selected.map(s=>s.code),[p.selected])
  const linkedStations=useMemo(()=>nearby.filter(row=>row.station.id!==active?.id),[nearby,active])
  const proximityLinks=useMemo(()=>showLinks&&active?{origin:active,stations:linkedStations.slice(0,80).map(row=>row.station),animated:animateLinks}:null,[showLinks,active,linkedStations,animateLinks])

  useEffect(()=>{
    const update=()=>{
      if(!frame.current)return
      const zoom=Number.parseFloat(getComputedStyle(document.documentElement).zoom)||1
      setHeight(Math.max(fullScreen?180:360,Math.floor((window.innerHeight-frame.current.getBoundingClientRect().top)/zoom)))
    }
    update()
    const observer=new ResizeObserver(update)
    if(frame.current?.parentElement)observer.observe(frame.current.parentElement)
    window.addEventListener('resize',update)
    const raf=requestAnimationFrame(update)
    return()=>{cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('resize',update)}
  },[fullScreen,panelOpen])

  return <div ref={frame} className="bb-network-map" data-console-open={panelOpen} data-map-fullscreen={fullScreen} style={{height}}>
    <TunisiaMap stations={p.stations} ownBrandSlug={p.ownBrandSlug} focusCode={p.focusCode} selectedCode={active?.code??null}
      className="bb-network-map-canvas h-full w-full" geographicOnly borderless showLegend={false}
      layers={{roads:false,traffic:false,projects:false}}
      onSelect={handleSelect} onViewDetail={station=>p.onDetail(station.id)}
      onToggleSelection={p.onToggleSelection} compareCodes={selectedCodes}
      radius={showRadius&&active?{lat:active.lat,lng:active.lng,meters:radiusKm*1000}:null}
      proximityLinks={proximityLinks}
    />
    <div className="bb-map-display-controls" role="group" aria-label="Affichage de la carte">
      <Button variant="outline" size="sm" onClick={()=>setPanelOpen(value=>!value)} aria-expanded={panelOpen} aria-controls="network-map-console"><Layers aria-hidden/>{panelOpen?'Replier la console':'Console & légende'}</Button>
    </div>
    {panelOpen && <aside className="bb-map-console" id="network-map-console" aria-label="Console du réseau">
      <div className="bb-map-console-heading"><div><p className="bb-eyebrow">RÉSEAU · EXPLORATION</p><h2>Lire le territoire</h2></div><button type="button" onClick={()=>setPanelOpen(false)} aria-label="Replier la console cartographique"><ChevronLeft aria-hidden/></button></div>
      <details open><summary>Enseignes & repères <span>{p.stations.length.toLocaleString('fr-FR')}</span></summary>
        <div className="bb-map-brand-legend">{brands.map(brand=><div key={brand.slug}><BrandLogo slug={brand.slug} name={brand.name} decorative/><span>{brand.name}</span><i style={{background:brand.color}} aria-hidden/></div>)}</div>
        <p className="bb-map-help">Les regroupements se détaillent au zoom. Un anneau vert signale une station ajoutée à votre sélection.</p>
      </details>
      <details open><summary>Proximité géographique <Radius aria-hidden/></summary>
        {active ? <>
          <div className="bb-map-anchor"><BrandLogo slug={active.brandSlug} name={active.brandName} decorative/><div><strong>{active.name}</strong><span>{active.code} · {nomGouvStation(active)}</span></div><button type="button" onClick={()=>setActiveCode(null)} aria-label="Effacer le point de référence"><X aria-hidden/></button></div>
          <label className="bb-map-radius-label">Rayon à vol d’oiseau<select aria-label="Rayon de proximité" value={radiusKm} onChange={event=>{setRadiusKm(Number(event.target.value));setShowRadius(true)}}>{Array.from(new Set([0.5,1,2,5,10,20,radiusKm])).sort((a,b)=>a-b).map(value=><option key={value} value={value}>{value<1?`${value*1000} m`:`${value} km`}</option>)}</select></label>
          <label className="bb-map-radius-toggle"><input type="checkbox" checked={showRadius} onChange={event=>setShowRadius(event.target.checked)}/>Afficher le périmètre</label>
          <label className="bb-map-radius-toggle"><input type="checkbox" checked={showLinks} onChange={event=>setShowLinks(event.target.checked)}/>Afficher les liaisons de proximité</label>
          <label className="bb-map-radius-toggle"><input type="checkbox" checked={animateLinks} disabled={!showLinks} onChange={event=>setAnimateLinks(event.target.checked)}/>Animer les pointillés</label>
          {showLinks&&<div className="bb-map-link-legend" aria-label="Légende des liaisons"><span><i className="bb-link-key-same"/>Même enseigne que le point</span><span><i className="bb-link-key-rival"/>Enseignes concurrentes</span><p>Distances directes, sans trajet routier. {linkedStations.length>80?`80 liaisons les plus proches sur ${linkedStations.length} ; réduisez le rayon pour détailler.`:`${linkedStations.length} liaison${linkedStations.length>1?'s':''} dans le périmètre filtré.`}</p></div>}
          <p className="bb-map-help">{positionPrecise(active)?`${nearby.length} station${nearby.length>1?'s':''} du résultat filtré dans ce rayon, point de référence inclus.`:'Position à relever : aucune distance n’est calculée depuis cette station.'}</p>
          <Button variant="outline" size="sm" disabled={!nearby.length} onClick={()=>{setShowRadius(true);p.onSelectMany(nearby.map(row=>row.station))}}><CheckSquare aria-hidden/>Sélectionner dans ce rayon</Button>
          <div className="bb-map-nearest">{nearby.filter(row=>row.station.id!==active.id).slice(0,6).map(({station,distance})=><button key={station.id} type="button" onClick={()=>p.onDetail(station.id)}><span>{station.name}</span><strong>{distance<1?`${Math.round(distance*1000)} m`:`${distance.toFixed(1)} km`}</strong></button>)}</div>
        </> : <p className="bb-map-help">Sélectionnez une station sur la carte pour explorer son voisinage, afficher un rayon et préparer une sélection multiple.</p>}
      </details>
      <details><summary>Sources & méthode</summary><p className="bb-map-help">Positions et attributs du référentiel, avec les personnalisations privées de votre enseigne. Les distances sont à vol d’oiseau. Le trafic captif est exprimé en véhicules par jour. Sa source et sa date de vérification sont consultables dans chaque fiche.</p></details>
    </aside>}
    {p.stations.length===0 && <div className="bb-map-empty" role="status">Aucune station ne correspond aux filtres. La carte reste disponible.</div>}
  </div>
}
