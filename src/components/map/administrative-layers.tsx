'use client'

import {useContext,useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import * as L from 'leaflet'
import {GeoJSON,Pane,useMap} from 'react-leaflet'
import type {AdministrativeBoundaries} from '@/lib/administrative-contract'

import {DEFAULT_DISTRICT_STYLE,type AdministrativeLevel,type BoundaryStyle} from '@/lib/map-basemaps'
import {MapStatusHostContext} from './map-status-host'

export function AdministrativeLayers({level:controlledLevel,showControl=true,controlHost,districtStyle=DEFAULT_DISTRICT_STYLE,paneName='administrative-boundaries',statusOffset=64}:{level?:AdministrativeLevel;showControl?:boolean;controlHost?:HTMLElement|null;districtStyle?:BoundaryStyle;paneName?:string;statusOffset?:number}={}){
  const map=useMap()
  const statusHost=useContext(MapStatusHostContext)
  const [host,setHost]=useState<HTMLElement|null>(null)
  const [selection,setLevel]=useState<AdministrativeLevel>('off')
  const level=controlledLevel??selection
  const [revision,setRevision]=useState(0)
  const [loaded,setLoaded]=useState<{key:string;data:AdministrativeBoundaries}|null>(null)
  const [failed,setFailed]=useState<{key:string;message:string}|null>(null)
  const key=`${level}:${revision}`
  const data=loaded?.key===key?loaded.data:null
  const error=failed?.key===key?failed.message:null

  useEffect(()=>{
    if(!showControl||controlHost!==undefined)return
    const control=new L.Control({position:'topright'})
    control.onAdd=()=>{
      const element=L.DomUtil.create('div','bb-administrative-control')
      element.style.marginRight='44px'
      L.DomEvent.disableClickPropagation(element)
      L.DomEvent.disableScrollPropagation(element)
      setHost(element)
      return element
    }
    control.addTo(map)
    return()=>{control.remove();setHost(null)}
  },[map,showControl,controlHost])

  useEffect(()=>{
    if(level==='off')return
    const controller=new AbortController()
    fetch(`/api/geography/boundaries?level=${level}`,{signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error(response.status===401?'Connexion requise.':response.status===403?'Accès non autorisé.':'Limites indisponibles.')
        const result:AdministrativeBoundaries=await response.json()
        if(!result.dataset)throw Error('Référentiel administratif indisponible.')
        return result
      })
      .then(result=>{if(!controller.signal.aborted)setLoaded({key,data:result})})
      .catch(error=>{if(!controller.signal.aborted)setFailed({key,message:error instanceof Error?error.message:'Chargement impossible.'})})
    return()=>controller.abort()
  },[level,key])

  const status=!showControl&&level!=='off'?<div title={data?`${data.dataset?.source} · contours simplifiés · livraison ${data.dataset?.receivedOn}`:undefined} style={statusHost?undefined:{top:statusOffset}} className={statusHost?`bb-map-inline-status bb-map-boundary-${level}`:'absolute right-3 z-[450] max-w-72 rounded-md border bg-background/95 px-3 py-2 text-xs text-foreground shadow-sm'} role={error?'alert':'status'}>
    {statusHost&&<strong>{level==='district'?'Districts':level==='governorate'?'Gouvernorats':'Délégations'} · </strong>}
    {error?<>{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>Réessayer</button></>:data?statusHost?String(data.collection.features.length):`${data.collection.features.length} territoires · contours simplifiés`:'Chargement des limites…'}
  </div>:null
  return <>
    {data&&level!=='off'&&<Pane name={paneName} style={{zIndex:320}}>
      <GeoJSON key={`${key}:${data.dataset?.version}`} data={data.collection} pane={paneName}
        style={level==='district'
          ? {color:districtStyle.color,weight:districtStyle.weight,opacity:.9,fill:false,dashArray:districtStyle.dashed?'7 5':undefined}
          : {color:level==='governorate'?'#167d99':'#bd7046',weight:level==='governorate'?1.8:1,opacity:.85,fill:false,dashArray:level==='delegation'?'4 4':undefined}}
        onEachFeature={(feature,layer)=>{
          const label=L.DomUtil.create('span')
          label.textContent=`${feature.properties.name} · ${feature.properties.code}`
          layer.bindTooltip(label,{sticky:true})
        }}/>
    </Pane>}
    {statusHost&&status?createPortal(status,statusHost):status}
    {(controlHost??host)&&showControl&&createPortal(<div style={{background:'var(--background, white)',color:'var(--foreground, #123b53)',border:'1px solid var(--border, #ccd5dc)',borderRadius:8,padding:'7px 10px',boxShadow:'0 2px 8px #0002',maxWidth:245}}>
      <label style={{display:'flex',gap:5,flexDirection:'column',fontSize:11}}>Limites administratives
        <select aria-label="Limites administratives" value={level} onChange={event=>setLevel(event.target.value as AdministrativeLevel)} style={{background:'var(--background, white)',color:'inherit',fontSize:12,padding:'5px 6px',border:'1px solid var(--border, #ccd5dc)',borderRadius:5}}>
          <option value="off">Masquées</option><option value="district">Districts de mon enseigne</option><option value="governorate">Gouvernorats</option><option value="delegation">Délégations</option>
        </select>
      </label>
      {level!=='off'&&!data&&!error&&<small role="status">Chargement des limites…</small>}
      {error&&<small role="alert">{error} <button type="button" onClick={()=>setRevision(value=>value+1)}>Réessayer</button></small>}
      {data&&<small style={{display:'block',maxWidth:190,marginTop:5,fontSize:10}} title={`${data.dataset?.source} · version ${data.dataset?.version}`}>
        {data.collection.features.length} territoires · livraison {data.dataset?.receivedOn.split('-').reverse().join('/')}<br/>Contours simplifiés pour l’affichage.
      </small>}
    </div>,(controlHost??host)!)}
  </>
}
