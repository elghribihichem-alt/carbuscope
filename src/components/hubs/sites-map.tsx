'use client'
import {useEffect,useRef,useState} from 'react'
import * as L from 'leaflet'
import {MapContainer,CircleMarker,Circle,Tooltip,useMap} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {BasemapLayers} from '@/components/map/basemap-layers'
import {AdministrativeLayers} from '@/components/map/administrative-layers'
import {MapStatusHostContext} from '@/components/map/map-status-host'
import {BASEMAPS,type BasemapId,type AdministrativeLevel} from '@/lib/map-basemaps'
import {locatedSite,SITE_KINDS,type HubSite,type HubStation} from '@/lib/hubs-workspace'
import styles from './workspace.module.css'
const color=(site:HubSite)=>site.dataMode==='DEMO'?'#8c74bd':site.kind==='NEW_BUILD'?'#167d99':site.kind==='CONVERSION'?'#d88637':'#159b82'
type Props={sites:HubSite[];stations:HubStation[];selected:HubSite|null;onSelect:(id:string)=>void;radius:number}
function MapContents({sites,stations,selected,onSelect,radius,basemap,onBasemap,levels,onLevels,statusRef}:Props&{basemap:BasemapId;onBasemap:(v:BasemapId)=>void;levels:Exclude<AdministrativeLevel,'off'>[];onLevels:(v:Exclude<AdministrativeLevel,'off'>[])=>void;statusRef:(node:HTMLDivElement|null)=>void}){
 const map=useMap(),toolbar=useRef<HTMLDivElement>(null),framed=useRef(false)
 useEffect(()=>{const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));observer.observe(map.getContainer());return()=>observer.disconnect()},[map])
 useEffect(()=>{if(toolbar.current){L.DomEvent.disableClickPropagation(toolbar.current);L.DomEvent.disableScrollPropagation(toolbar.current)}},[])
 useEffect(()=>{if(selected&&locatedSite(selected))map.flyTo([selected.lat,selected.lng],Math.max(map.getZoom(),12),{duration:.4})},[selected,map])
 function frame(){const points=sites.filter(locatedSite);if(points.length)map.fitBounds(points.map(s=>[s.lat,s.lng] as [number,number]),{padding:[65,65],maxZoom:13});else map.fitBounds([[30.1,7.4],[37.7,11.95]],{padding:[10,10]})}
 useEffect(()=>{if(!framed.current&&sites.some(locatedSite)){framed.current=true;const pts=sites.filter(locatedSite);map.fitBounds(pts.map(s=>[s.lat,s.lng] as [number,number]),{padding:[70,70],maxZoom:12,animate:false})}},[map,sites])
 return <>
 <div className={styles.mapToolbar} ref={toolbar} role="toolbar" aria-label="Commandes de la carte des hubs"><button aria-label="Zoomer la carte des hubs" onClick={()=>map.zoomIn()}>+</button><button aria-label="Dézoomer la carte des hubs" onClick={()=>map.zoomOut()}>−</button><label>Fond<select aria-label="Fond de carte des hubs" value={basemap} onChange={e=>onBasemap(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([id,b])=><option key={id} value={id}>{b.label}</option>)}</select></label><fieldset><legend>Limites</legend>{(['district','governorate','delegation'] as const).map((l,i)=><label key={l}><input type="checkbox" checked={levels.includes(l)} onChange={e=>onLevels(e.target.checked?[...levels,l]:levels.filter(v=>v!==l))}/>{['Districts','Gouvernorats','Délégations'][i]}</label>)}</fieldset><button onClick={frame}>Cadrer</button><div ref={statusRef} className={styles.mapStatuses}/></div>
 {levels.map(level=><AdministrativeLayers key={level} level={level} showControl={false} paneName={'hubs-'+level}/>)}
 {stations.filter(s=>locatedSite(s)).map(s=><CircleMarker key={s.id} center={[s.lat,s.lng]} radius={3} pathOptions={{color:'#fff',weight:1,fillColor:'#667d8c',fillOpacity:.65}}><Tooltip>{s.name} · {s.brandName}<br/>Services recensés : {s.services.join(', ')||'Non renseignés'}</Tooltip></CircleMarker>)}
 {selected&&locatedSite(selected)&&<Circle center={[selected.lat,selected.lng]} radius={radius*1000} pathOptions={{color:color(selected),weight:1.5,fillOpacity:.06,dashArray:'6 5'}}/>}
 {sites.filter(locatedSite).map(s=><CircleMarker key={s.id} center={[s.lat,s.lng]} radius={selected?.id===s.id?11:8} pathOptions={{color:selected?.id===s.id?'#123b53':'#fff',weight:2.5,fillColor:color(s),fillOpacity:1}} eventHandlers={{click:()=>onSelect(s.id)}}><Tooltip>{s.name}<br/>{SITE_KINDS[s.kind]}{s.dataMode==='DEMO'?' · Démonstration':''}</Tooltip></CircleMarker>)}
 </>
}
export default function SitesMap(props:Props){
 const [basemap,setBasemap]=useState<BasemapId>('blackbaril'),[levels,setLevels]=useState<Exclude<AdministrativeLevel,'off'>[]>([]),[host,setHost]=useState<HTMLDivElement|null>(null)
 return <MapStatusHostContext.Provider value={host}><MapContainer center={[34.5,9.7]} zoom={7} zoomControl={false} minZoom={6} maxZoom={18} maxBounds={[[30,7.3],[37.8,12.1]]} maxBoundsViscosity={1} style={{height:'100%',width:'100%',borderRadius:0}}><BasemapLayers initial={basemap} controls={false} language="fr" vectorTheme="auto"/><MapContents {...props} basemap={basemap} onBasemap={setBasemap} levels={levels} onLevels={setLevels} statusRef={setHost}/></MapContainer></MapStatusHostContext.Provider>
}
