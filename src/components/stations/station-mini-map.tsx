'use client'
import {useEffect,useState} from 'react'
import {MapContainer,TileLayer,CircleMarker,Tooltip,useMap} from 'react-leaflet'
import type {StationDTO} from '@/lib/types'
import 'leaflet/dist/leaflet.css'

function Frame({stations}:{stations:StationDTO[]}){
 const map=useMap()
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{map.invalidateSize();if(stations.length>1)map.fitBounds(stations.map(s=>[s.lat,s.lng] as [number,number]),{padding:[28,28],maxZoom:15,animate:false})})
  const observer=new ResizeObserver(()=>map.invalidateSize())
  observer.observe(map.getContainer())
  return()=>{cancelAnimationFrame(frame);observer.disconnect()}
 },[map,stations])
 return null
}
/**
 * Mini-carte. `sansSelection` : toutes les stations au même rang (vue d'une
 * délégation) ; sinon la première est « la station sélectionnée ».
 * Stations aux coordonnées identiques (fréquent dans le fichier source) : un
 * seul repère, avec leur nombre affiché dessus, au lieu de pastilles empilées
 * dont une seule se voit.
 */
export default function StationMiniMap({station,nearby,sansSelection=false}:{station:StationDTO;nearby:StationDTO[];sansSelection?:boolean}){
 const [tileError,setTileError]=useState(false)
 const stations=[station,...nearby]
 const groupes=[...stations.reduce((m,s)=>{const k=`${s.lat.toFixed(5)}|${s.lng.toFixed(5)}`;m.set(k,[...(m.get(k)??[]),s]);return m},new Map<string,StationDTO[]>()).values()]
 return <div className="bb-mini-map-frame">
  <MapContainer center={[station.lat,station.lng]} zoom={15} scrollWheelZoom={false} keyboard={false} attributionControl style={{height:'100%',width:'100%'}} aria-label={`Localisation de ${station.name}`}>
   <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}" attribution="Tuiles &copy; Esri, HERE, Garmin" maxZoom={16} eventHandlers={{tileerror:()=>setTileError(true)}}/>
   <Frame stations={stations}/>
   {groupes.map(groupe=>{const s=groupe[0],choisie=!sansSelection&&groupe.some(x=>x.id===station.id),multiple=groupe.length>1;return <CircleMarker key={s.id} center={[s.lat,s.lng]} radius={choisie?10:multiple?9:6} pathOptions={{color:choisie?'#14181f':'#fff',weight:choisie?3:2,fillColor:s.brandColor,fillOpacity:1}}>{multiple?<Tooltip permanent direction="center" className="bb-mini-map-compte">{groupe.length}</Tooltip>:<Tooltip direction="top">{choisie?'Station sélectionnée · ':''}{s.name}</Tooltip>}</CircleMarker>})}
  </MapContainer>
  {tileError&&<p className="bb-map-fallback" role="status">Fond indisponible · positions conservées</p>}
 </div>
}
