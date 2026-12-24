'use client'
import {CartographicControls} from '@/components/map/cartographic-controls'

import { memo, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { CircleMarker, MapContainer, Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { BasemapLayers } from '@/components/map/basemap-layers'
import { AdministrativeLayers } from '@/components/map/administrative-layers'
import { stationLogoIcon } from '@/components/map/station-logo-icon'
import { MapStatusHostContext } from '@/components/map/map-status-host'
import { LOUAGE_MAP_STATIONS } from '@/lib/louage-reference'
import { LOUAGE_CATEGORIES } from '@/lib/louages'
import { networkPosition, tripProgress, type NetworkLine, type NetworkSchedule } from '@/lib/louage-network'
import { locatableStation } from '@/lib/radar-territories'
import { mentionPosition } from '@/lib/proximite-stations'
import type { StationDTO } from '@/lib/types'
import { BASEMAPS, type BasemapId, type AdministrativeLevel } from '@/lib/map-basemaps'
import { PROVIDED_ROUTE_COLOR } from '@/lib/louage-map-colors'
import styles from './network.module.css'

type Props = { onBasemap:(base:BasemapId)=>void; onBoundaries:(levels:Exclude<AdministrativeLevel,'off'>[])=>void; lines: NetworkLine[]; schedule: NetworkSchedule; stations: StationDTO[]; clock: MutableRefObject<number>; basemap: BasemapId; boundaries: Exclude<AdministrativeLevel, 'off'>[]; ownBrand: string | null; showGares: boolean; showFuel: boolean; selectedIds: string[] | null; onStation: (id: string) => void; onLine: (id: string) => void }
const FuelLayer = memo(function FuelLayer({ stations, ownBrand, onStation }: Pick<Props, 'stations' | 'ownBrand' | 'onStation'>) {
  const map = useMap(), [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  return <>{stations.filter(locatableStation).map(station => {
    const icon = zoom >= 12 ? stationLogoIcon(station, false, station.brandSlug === ownBrand) : null
    return icon ? <Marker key={station.id} position={[station.lat,station.lng]} icon={icon} title={station.name} bubblingMouseEvents={false} eventHandlers={{click:()=>onStation(station.id)}}><Tooltip>{station.name} · {station.brandName}{mentionPosition(station)}</Tooltip></Marker>
      : <CircleMarker key={station.id} center={[station.lat,station.lng]} radius={station.brandSlug===ownBrand?3.6:2.5} className="bb-network-fuel" bubblingMouseEvents={false} pathOptions={{color:station.brandSlug===ownBrand?'#108c98':'#fff',weight:1,fillColor:station.brandColor||'#64748b',fillOpacity:.85}} eventHandlers={{click:()=>onStation(station.id)}}><Tooltip>{station.name} · {station.brandName}</Tooltip></CircleMarker>
  })}</>
})
const RoutesLayer = memo(function RoutesLayer({ lines, selectedIds, onLine }: Pick<Props,'lines'|'selectedIds'|'onLine'>) {
  return <>{lines.map(line => {
    const chosen=selectedIds===null||selectedIds.includes(line.id),color=line.geometry?PROVIDED_ROUTE_COLOR:LOUAGE_CATEGORIES[line.category].color
    if (line.geometry) {
      const parts: L.LatLngTuple[][] = []
      let current: L.LatLngTuple[] | null = null
      for (const step of line.geometry.steps) {
        if (step.gap) { current = null; continue }
        if (!current) { current = [[step.from[1], step.from[0]]]; parts.push(current) }
        current.push([step.to[1], step.to[0]])
      }
      return parts.map((part,index)=><Polyline key={`${line.id}:${index}`} positions={part} pathOptions={{color,weight:chosen?3:1.5,opacity:chosen ? .85 : .2}} eventHandlers={{click:()=>onLine(line.id)}}><Tooltip sticky>{line.origin.name} ↔ {line.destination.name} · géométrie partielle</Tooltip></Polyline>)
    }
    return <Polyline key={line.id} positions={[[line.origin.lat,line.origin.lng],[line.destination.lat,line.destination.lng]]} pathOptions={{color,weight:chosen?2:1,opacity:chosen ? .7 : .2,dashArray:'6 8'}} eventHandlers={{click:()=>onLine(line.id)}}><Tooltip>{line.origin.name} ↔ {line.destination.name}<br/>Liaison O–D schématique · aucune route relevée</Tooltip></Polyline>
  })}</>
})
const GaresLayer = memo(function GaresLayer(){return <>{LOUAGE_MAP_STATIONS.map(station=><CircleMarker key={station.id} className="bb-network-gare" center={[station.lat,station.lng]} radius={6} pathOptions={{color:'#fff',weight:2,fillColor:station.setting==='RURAL'?'#b88c0a':'#123b53',fillOpacity:1}}><Tooltip><strong>{station.name}</strong><br/>{station.id} · {station.setting==='RURAL'?'Rural':'Urbain'}<br/>{station.source}</Tooltip></CircleMarker>)}</>})

function MovingSymbols({ schedule, lines, clock }: Pick<Props,'schedule'|'lines'|'clock'>) {
  const map=useMap()
  useEffect(()=>{
    let frame=0,last=0,lastMinute=NaN,disposed=false
    const symbols=new Map<string,L.Marker>()
    const byLine=new Map(lines.map(line=>[line.id,line]))
    const tick=(now:number)=>{
      if(disposed)return
      if(now-last>=40&&clock.current!==lastMinute){
        last=now;lastMinute=clock.current;const active=schedule.trips.filter(trip=>trip.departure<=clock.current&&trip.arrival>clock.current),counts=new Map<string,number>()
        for(const trip of active)counts.set(trip.lineId,(counts.get(trip.lineId)??0)+1)
        const displayed=new Set<string>(),perLine=new Map<string,number>()
        for(const trip of active){
          if((perLine.get(trip.lineId)??0)>=6)continue
          perLine.set(trip.lineId,(perLine.get(trip.lineId)??0)+1)
          const line=byLine.get(trip.lineId);if(!line)continue
          const progress=tripProgress(trip,clock.current),point=networkPosition(line,trip.direction==='outward'?progress:1-progress)
          if(!point)continue
          displayed.add(trip.id)
          let symbol=symbols.get(trip.id)
          if(!symbol){
            const color=line.geometry?'#108c98':LOUAGE_CATEGORIES[line.category].color
            symbol=L.marker([point[1],point[0]],{icon:L.divIcon({className:`${styles.vehicle} bb-network-vehicle`,html:`<span style="background:${color}">${line.geometry?'●':'›'}</span>`,iconSize:[19,19],iconAnchor:[9.5,9.5]}),zIndexOffset:1500,interactive:false,keyboard:false}).addTo(map)
            symbols.set(trip.id,symbol)
          }
          symbol.setLatLng([point[1],point[0]])
          const element=symbol.getElement();if(element){element.dataset.lineId=trip.lineId;element.dataset.groupCount=String(counts.get(trip.lineId)??0)}
        }
        for(const[id,symbol]of symbols)if(!displayed.has(id)){symbol.remove();symbols.delete(id)}
      }
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return()=>{disposed=true;cancelAnimationFrame(frame);for(const symbol of symbols.values())symbol.remove()}
  },[map,schedule,lines,clock])
  return null
}

function focusLines(map:L.Map, lines:NetworkLine[], selectedIds:string[]|null) {
  const points=lines.filter(line=>selectedIds===null||selectedIds.includes(line.id)).flatMap(line=>[[line.origin.lat,line.origin.lng],[line.destination.lat,line.destination.lng]] as L.LatLngTuple[])
  if(points.length)map.fitBounds(L.latLngBounds(points),{paddingTopLeft:[35,65],paddingBottomRight:[35,100],maxZoom:11,animate:false})
}
function MapTools({basemap,onBasemap,boundaries,onBoundaries,statusRef,lines,selectedIds}:Pick<Props,'onBasemap'|'boundaries'|'onBoundaries'>&{basemap:BasemapId;statusRef:(node:HTMLDivElement|null)=>void;lines:NetworkLine[];selectedIds:string[]|null}){
  const map=useMap(),root=useRef<HTMLDivElement>(null)
  const framed=useRef('')
  const key=lines.filter(line=>selectedIds===null||selectedIds.includes(line.id)).map(line=>line.id).join('|')
  useEffect(()=>{if(framed.current===key)return;framed.current=key;focusLines(map,lines,selectedIds)},[map,key,lines,selectedIds])
  useEffect(()=>{if(root.current){L.DomEvent.disableClickPropagation(root.current);L.DomEvent.disableScrollPropagation(root.current)}const observer=new ResizeObserver(()=>map.invalidateSize({pan:true}));observer.observe(map.getContainer());return()=>observer.disconnect()},[map])
  return <div ref={root} className={styles.mapTools} role="toolbar" aria-label="Commandes de la carte du maillage"><button type="button" aria-label="Zoomer le maillage" onClick={()=>map.zoomIn()}>+</button><button type="button" aria-label="Dézoomer le maillage" onClick={()=>map.zoomOut()}>−</button><button type="button" onClick={()=>focusLines(map,lines,selectedIds)}>Cadrer les lignes</button><button type="button" onClick={()=>map.fitBounds([[30.4,7.6],[37.4,11.5]],{padding:[30,30],animate:false})}>Tunisie</button><CartographicControls inline basemap={basemap} onBasemap={onBasemap} levels={boundaries} onLevels={onBoundaries}/><div ref={statusRef} className={styles.mapStatuses}>{basemap!=='blackbaril'&&<span>{BASEMAPS[basemap].label}</span>}</div></div>
}
export default function NetworkMap(props:Props){
  const[host,setHost]=useState<HTMLDivElement|null>(null)
  return <MapStatusHostContext.Provider value={host}><MapContainer center={[35.9,10.1]} zoom={8} minZoom={6} maxZoom={18} zoomControl={false} maxBounds={[[30,7.3],[37.8,12.1]]} maxBoundsViscosity={1} style={{height:'100%',width:'100%',borderRadius:0}}>
    <BasemapLayers initial={props.basemap} controls={false} language="fr" vectorTheme="auto"/>
    <MapTools onBasemap={props.onBasemap} boundaries={props.boundaries} onBoundaries={props.onBoundaries} basemap={props.basemap} statusRef={setHost} lines={props.lines} selectedIds={props.selectedIds}/>
    {props.boundaries.map(level=><AdministrativeLayers key={level} level={level} showControl={false} paneName={`network-${level}`}/>)}
    {props.showFuel&&<FuelLayer stations={props.stations} ownBrand={props.ownBrand} onStation={props.onStation}/>}
    <RoutesLayer lines={props.lines} selectedIds={props.selectedIds} onLine={props.onLine}/>
    {props.showGares&&<GaresLayer/>}
    <MovingSymbols lines={props.lines} schedule={props.schedule} clock={props.clock}/>
  </MapContainer></MapStatusHostContext.Provider>
}
