'use client'

import {useEffect,useState} from 'react'
import type {AdministrativeLocation} from '@/lib/administrative-contract'

export function StationAdministrativeArea({lat,lng}:{lat:number;lng:number}){
  const [opened,setOpened]=useState(false)
  const [revision,setRevision]=useState(0)
  const [loaded,setLoaded]=useState<{key:string;data:AdministrativeLocation}|null>(null)
  const [failed,setFailed]=useState<{key:string;message:string}|null>(null)
  const key=`${lat}:${lng}:${revision}`
  const data=loaded?.key===key?loaded.data:null
  const error=failed?.key===key?failed.message:null

  useEffect(()=>{
    if(!opened)return
    const controller=new AbortController()
    const query=new URLSearchParams({lat:String(lat),lng:String(lng)})
    fetch(`/api/geography/locate?${query}`,{signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error('Rattachement géographique indisponible.')
        return response.json() as Promise<AdministrativeLocation>
      })
      .then(result=>{if(!controller.signal.aborted)setLoaded({key,data:result})})
      .catch(error=>{if(!controller.signal.aborted)setFailed({key,message:error instanceof Error?error.message:'Recherche impossible.'})})
    return()=>controller.abort()
  },[opened,lat,lng,key])

  return <details className="mt-3 rounded-lg border px-3 py-2 text-xs" onToggle={event=>setOpened(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Vérifier le rattachement géographique</summary>
    {opened&&<div className="mt-2 space-y-2">
      {!data&&!error&&<p role="status">Recherche dans le découpage administratif…</p>}
      {error&&<p role="alert">{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>Réessayer</button></p>}
      {data&&<>
        <p className="font-medium">{data.status==='RESOLVED'?'Rattachement proposé':data.status==='REVIEW'?'Position à examiner près des limites':data.status==='OUTSIDE'?'Position hors des limites fournies':'Référentiel indisponible'}</p>
        {data.governorates.length>0&&<p>Gouvernorat{data.governorates.length>1?'s':''} · {data.governorates.map(area=>`${area.name} (${area.code})`).join(' / ')}</p>}
        {data.delegations.length>0&&<p>Délégation{data.delegations.length>1?'s':''} · {data.delegations.map(area=>`${area.name} (${area.code})`).join(' / ')}</p>}
        {data.status==='REVIEW'&&<p>Plusieurs rattachements, un écart entre couches ou une limite à moins de {data.boundaryToleranceMeters} m nécessitent une vérification.</p>}
        {data.dataset&&<p className="text-muted-foreground">Source · {data.dataset.source} · livraison {data.dataset.receivedOn.split('-').reverse().join('/')}. Proposition calculée sur les coordonnées de cette fiche. Confirmez-la dans l’édition de la station.</p>}
      </>}
    </div>}
  </details>
}
