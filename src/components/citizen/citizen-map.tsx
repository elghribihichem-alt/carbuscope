'use client'
import {useEffect,useState} from 'react'
import {MapContainer,Marker,Tooltip,CircleMarker,useMap,useMapEvents} from 'react-leaflet'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {BasemapLayers} from '@/components/map/basemap-layers'
import {stationLogoIcon} from '@/components/map/station-logo-icon'
import {locatedCitizen,type CitizenStation} from '@/lib/citizen'
const bounds:L.LatLngBoundsExpression=[[30.1,7.4],[37.7,11.95]]
function Pins({stations,onSelect}:{stations:CitizenStation[];onSelect:(s:CitizenStation)=>void}){
 const map=useMap(),[zoom,setZoom]=useState(map.getZoom());useMapEvents({zoomend:()=>setZoom(map.getZoom())})
 const located=stations.filter(locatedCitizen),groups=new Map<string,typeof located>()
 const step=zoom<8?.45:zoom<10?.12:0
 for(const s of located){const key=step?`${Math.floor(s.lat/step)}:${Math.floor(s.lng/step)}`:s.id;const group=groups.get(key)??[];group.push(s);groups.set(key,group)}
 return <>{[...groups].map(([key,rows])=>{const s=rows[0];if(rows.length>1){const lat=rows.reduce((n,s)=>n+s.lat,0)/rows.length,lng=rows.reduce((n,s)=>n+s.lng,0)/rows.length;const icon=L.divIcon({className:'bc-cluster',html:`<span>${rows.length}</span>`,iconSize:[36,36],iconAnchor:[18,18]});return <Marker key={key} position={[lat,lng]} icon={icon} eventHandlers={{click:()=>map.setView([lat,lng],Math.min(zoom+2,14))}}><Tooltip>{rows.length} stations · zoomer pour explorer</Tooltip></Marker>}
 const icon=stationLogoIcon(s,false);return icon?<Marker key={key} position={[s.lat,s.lng]} icon={icon} eventHandlers={{click:()=>onSelect(s)}}><Tooltip>{s.name} · {s.brandName}</Tooltip></Marker>:<CircleMarker key={key} center={[s.lat,s.lng]} radius={6} eventHandlers={{click:()=>onSelect(s)}}/>
 })}</>
}
function Locate({position}:{position:{lat:number;lng:number}|null}){const map=useMap();useEffect(()=>{if(position)map.setView([position.lat,position.lng],12)},[map,position]);return position?<CircleMarker center={[position.lat,position.lng]} radius={7} pathOptions={{color:'#fff',weight:3,fillColor:'#147fe5',fillOpacity:1}}><Tooltip>Position de votre appareil</Tooltip></CircleMarker>:null}
export default function CitizenMap({stations,position,onSelect}:{stations:CitizenStation[];position:{lat:number;lng:number}|null;onSelect:(s:CitizenStation)=>void}){return <MapContainer bounds={bounds} maxBounds={bounds} maxBoundsViscosity={1} minZoom={6} maxZoom={19} scrollWheelZoom className="bc-leaflet"><BasemapLayers initial="blackbaril" controls={false} administrativeLevel="off"/><Pins stations={stations} onSelect={onSelect}/><Locate position={position}/></MapContainer>}
