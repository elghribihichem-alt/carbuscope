'use client'
import {BasemapLayers} from '@/components/map/basemap-layers'
import {useEffect,useMemo,useState} from 'react'
import {MapContainer,CircleMarker,Marker,Popup,Tooltip,useMap,useMapEvents} from 'react-leaflet'
import {divIcon,latLngBounds,point,type LatLngBoundsExpression} from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {urbanCoordinate,urbanType,type UrbanSupport} from '@/lib/media/urban-park'
import {clusterUrbanSupports} from '@/lib/media/urban-clusters'
const bounds:LatLngBoundsExpression=[[30.2,7.5],[37.6,11.7]]
const colors:Record<string,string>={GRAND_FORMAT:'#168c91',PANNEAU:'#168c91',MUR:'#b96b45',MURAL:'#b96b45',UNIPOLE:'#755abd',TOITURE:'#b07b1b',ABRIBUS:'#3974ad'}
type Props={supports:UrbanSupport[];selected:ReadonlySet<string>;onToggle:(id:string)=>void;onDetail:(id:string)=>void;focus:string|null;focusNonce?:number;fullScreen:boolean}
function Effects({points,focus,focusNonce}:{points:UrbanSupport[];focus:string|null;focusNonce?:number}){
 const map=useMap(),signature=points.map(p=>[p.id,p.lat,p.lng].join(':')).join('|')
 useEffect(()=>{
  let frame=0,positioned=false
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const container=map.getContainer()
   // Tab transitions can leave a mounted map at 0 × 0. Leaflet must not
   // calculate its camera until ResizeObserver reports a visible canvas.
   if(!container.isConnected||container.clientWidth<2||container.clientHeight<2)return
   map.invalidateSize({pan:false})
   if(positioned)return
   map.stop()
   const target=points.find(p=>p.id===focus)
   if(target)map.setView([target.lat!,target.lng!],16,{animate:false})
   else if(points.length)map.fitBounds(points.map(p=>[p.lat!,p.lng!] as [number,number]),{padding:[40,40],maxZoom:12,animate:false})
   else map.fitBounds(bounds,{animate:false})
   positioned=true
  })}
  const observer=new ResizeObserver(update);observer.observe(map.getContainer());update()
  return()=>{observer.disconnect();cancelAnimationFrame(frame)}
 },[map,signature,focus,focusNonce])
 return null
}
function ClusteredSupports({points,selected,onToggle,onDetail,focus}:{points:UrbanSupport[];selected:ReadonlySet<string>;onToggle:Props['onToggle'];onDetail:Props['onDetail'];focus:string|null}){
 const map=useMap(),[zoom,setZoom]=useState(map.getZoom())
 useMapEvents({zoomend:()=>setZoom(map.getZoom())})
 const clusters=useMemo(()=>clusterUrbanSupports(points.filter(p=>p.id!==focus),zoom,zoom>=15?27:46),[points,zoom,focus]),focused=points.find(p=>p.id===focus)
 function support(p:UrbanSupport){const chosen=p.faces.some(f=>selected.has(f.id)),color=colors[p.type]??'#527687';return <CircleMarker key={p.id} center={[p.lat!,p.lng!]} radius={chosen?14:11} pathOptions={{color:chosen?'#123b53':color,weight:chosen?4:2,fillColor:chosen?color:'#fff',fillOpacity:1}}><Tooltip permanent direction="center" className={`bb-urban-marker-label ${chosen?'is-selected':''}`} opacity={1}>{p.type==='UNIPOLE'?'U':p.type==='TOITURE'?'T':p.type==='MUR'||p.type==='MURAL'?'M':p.type==='ABRIBUS'?'A':'P'}</Tooltip><Popup><div className="bb-urban-popup"><small>{p.code} · {urbanType(p.type)}</small><strong>{p.name}</strong><p>{p.format} · {p.city||p.delegation}</p><em>{p.source.kind==='DEMO'?'Exemple fictif':p.position==='APPROXIMATE'?'Position approximative · accès restreint':p.position==='RECORDED'?'Coordonnées du relevé transmis':'Emplacement à vérifier'}</em><button type="button" onClick={()=>onDetail(p.id)}>Ouvrir la fiche du support</button>{p.faces.map(f=><label key={f.id}><input type="checkbox" aria-label={`Sélectionner la face ${f.code} sur la carte`} disabled={f.access!=='FULL'} checked={selected.has(f.id)} onChange={()=>onToggle(f.id)}/>{f.code}{f.access!=='FULL'?' · restreinte':''}</label>)}</div></Popup></CircleMarker>}
 return <>{clusters.map(cluster=>{
  if(cluster.members.length===1)return support(cluster.members[0])
  const count=cluster.members.length,chosen=cluster.members.filter(p=>p.faces.some(f=>selected.has(f.id))).length,faces=cluster.members.reduce((n,p)=>n+p.faces.length,0),label=`${count} supports · ${faces} faces${chosen?` · ${chosen} supports avec sélection`:''}`
  return <Marker key={cluster.id} position={[cluster.lat,cluster.lng]} title={label} alt={label} keyboard icon={divIcon({className:'bb-urban-cluster-marker',html:`<span class="bb-map-cluster${chosen?' is-selected':''}">${count}</span>`,iconSize:[42,42],iconAnchor:[21,21]})} eventHandlers={{click:()=>{if(map.getZoom()<18){const extent=latLngBounds(cluster.members.map(p=>[p.lat!,p.lng!] as [number,number])),next=Math.min(18,Math.max(map.getZoom()+1,Math.min(map.getZoom()+3,map.getBoundsZoom(extent,false,point(140,140)))));map.flyTo(extent.getCenter(),next,{duration:.45})}}}}>
   <Tooltip>{label} · cliquer pour détailler</Tooltip>
   {zoom>=17&&<Popup><div className="bb-urban-popup"><strong>{count} supports proches</strong><p>{faces} faces visibles · les points peuvent partager le même emplacement.</p><div className="bb-urban-cluster-list">{cluster.members.map(p=><button type="button" key={p.id} onClick={()=>onDetail(p.id)}><strong>{p.code}</strong><span>{p.name} · {p.faces.length} face(s)</span></button>)}</div></div></Popup>}
  </Marker>
 })}{focused&&support(focused)}</>
}
export function UrbanParkMap(props:Props){
 const points=useMemo(()=>props.supports.filter(p=>urbanCoordinate(p.lat,p.lng)),[props.supports])
 return <div className="bb-urban-map-canvas"><MapContainer bounds={bounds} maxBounds={[[29.5,6.5],[38.5,13]]} maxBoundsViscosity={1} minZoom={6} maxZoom={18} scrollWheelZoom style={{height:'100%',width:'100%'}}><BasemapLayers/><Effects points={points} focus={props.focus} focusNonce={props.focusNonce}/><ClusteredSupports points={points} selected={props.selected} onToggle={props.onToggle} onDetail={props.onDetail} focus={props.focus}/></MapContainer></div>
}
