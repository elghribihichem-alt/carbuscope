'use client'
import {useEffect,useState} from 'react'
import {MapContainer,TileLayer,CircleMarker,Tooltip,useMap} from 'react-leaflet'
import type {UrbanSupport} from '@/lib/media/urban-park'
import 'leaflet/dist/leaflet.css'
function Resize(){const map=useMap();useEffect(()=>{const obs=new ResizeObserver(()=>map.invalidateSize());obs.observe(map.getContainer());return()=>obs.disconnect()},[map]);return null}
export default function UrbanMiniMap({support:p}:{support:UrbanSupport}){
 const [tileError,setTileError]=useState(false)
 return <div className="bb-urban-mini-map" aria-label={`Localisation indicative de ${p.code}`}><MapContainer center={[p.lat!,p.lng!]} zoom={15} scrollWheelZoom={false} zoomControl={false} dragging={false} doubleClickZoom={false} keyboard={false} style={{height:'100%',width:'100%'}}><TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' eventHandlers={{tileerror:()=>setTileError(true)}}/><Resize/><CircleMarker center={[p.lat!,p.lng!]} radius={9} pathOptions={{color:'#123b53',fillColor:'#168c91',fillOpacity:1,weight:3}}><Tooltip>{p.code} · position {p.position==='DEMO'?'illustrative':'à vérifier'}</Tooltip></CircleMarker></MapContainer>{tileError&&<small role="status">Fond indisponible · repère conservé</small>}</div>
}
