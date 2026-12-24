'use client'
import {useEffect,useState,type ReactNode} from 'react'
import {Pencil,Save,X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {STATUS_LABELS,SERVICE_LABELS,type StationDTO} from '@/lib/types'
import {stationFieldKnown} from '@/lib/station-source'
import {ROAD_RELATIONS} from '@/lib/station-roads'
import {stationSectionPatch,stationSectionValues,type StationSection} from '@/lib/station-section-edit'
import {useLieux} from '@/components/territoire/lieux'
import './station-section-editor.css'

type Props={section:StationSection;title:ReactNode;label:string;station:StationDTO;canEdit:boolean;active:StationSection|null;onActive:(s:StationSection|null)=>void;onSaved:(station:StationDTO)=>void;children:ReactNode;heading?:'h3'|'h4'}
export function StationSectionEditor(p:Props){
 const editing=p.active===p.section
 return <div className="bb-station-section"><div className="bb-station-section-heading">{p.heading==='h4'?<h4>{p.title}</h4>:<h3>{p.title}</h3>}{p.canEdit&&!p.active&&<button type="button" className="bb-section-pencil" onClick={()=>p.onActive(p.section)} aria-label={`Modifier ${p.label} de ${p.station.name}`} title={`Modifier ${p.label}`}><Pencil aria-hidden/></button>}</div>{editing?<SectionForm key={p.station.id+':'+p.section} {...p}/>:p.children}</div>
}
function SectionForm(p:Props){
 const lieux=useLieux()
 const [initial]=useState(p.station),[v,setV]=useState(()=>stationSectionValues(p.station))
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false)
 const [options,setOptions]=useState<string[]|null>(null),[loadError,setLoadError]=useState(''),[retry,setRetry]=useState(0)
 useEffect(()=>{
  if(p.section!=='services'&&p.section!=='roads')return
  const ctrl=new AbortController()
  fetch(p.section==='services'?'/api/services':'/api/tenant/road-references',{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('Catalogue indisponible.');return r.json()}).then(data=>{setOptions(p.section==='services'?data.services.map((s:{slug:string})=>s.slug):data.references);setLoadError('')}).catch(e=>{if(e.name!=='AbortError')setLoadError('Impossible de charger le catalogue. Réessayez avant d’enregistrer.')})
  return()=>ctrl.abort()
 },[p.section,retry])
 const update=<K extends keyof typeof v>(key:K,value:typeof v[K])=>setV(old=>({...old,[key]:value}))
 const partialServices=p.section==='services'&&!stationFieldKnown(initial,'services')
 const closure=p.section==='operation'&&v.status==='CLOSED'&&initial.status!=='CLOSED'
 async function save(e:React.FormEvent){
  e.preventDefault();if(saving||!p.canEdit)return
  setError('')
  try{
   if((closure||partialServices)&&!confirmed)throw Error('Veuillez confirmer la modification ci-dessous.')
   const patch=stationSectionPatch(p.section,initial,v)
   if(!Object.keys(patch).length){p.onActive(null);return}
   if(!initial.editVersion)throw Error('Rechargez la fiche avant de la modifier : sa version est indisponible.')
   setSaving(true)
   const r=await fetch(`/api/stations/${encodeURIComponent(initial.id)}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...patch,expectedVersion:initial.editVersion})})
   const data=await r.json()
   if(!r.ok)throw Error(data.error??'Enregistrement refusé.')
   p.onActive(null);p.onSaved(data.station)
  }catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible.')}finally{setSaving(false)}
 }
 return <form className="bb-section-form" aria-label={`Édition ${p.label}`} onSubmit={save}><fieldset disabled={saving}>
  {p.section==='operation'&&<><label>Statut<select value={v.status} onChange={e=>{update('status',e.target.value as typeof v.status);setConfirmed(false)}}>{Object.entries(STATUS_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Trafic (véhicules / jour)<input type="number" min="0" step="1" value={v.traffic} placeholder="Non renseigné" onChange={e=>update('traffic',e.target.value)}/></label><small>Laisser vide conserve la donnée actuelle.</small></>}
  {p.section==='hours'&&<>{(['open24','open7j'] as const).map(key=><label className="bb-section-choice" key={key}><input type="checkbox" checked={v[key]} onChange={e=>update(key,e.target.checked)}/>{key==='open24'?'Ouverture 24h/24':'Ouverture 7j/7'}</label>)}</>}
  {p.section==='identity'&&<><small>Référence {initial.code} · {initial.brandName}. Le district est déduit du gouvernorat.</small>{(['name','address'] as const).map(key=><label key={key}>{key==='name'?'Nom de la station':'Adresse complète'}<input required={key==='name'} maxLength={key==='name'?120:200} value={v[key]} onChange={e=>update(key,e.target.value)}/></label>)}<label>Gouvernorat<select value={v.gouvernorat} onChange={e=>{update('gouvernorat',e.target.value);update('delegation','')}}>{lieux.gouvernorats.map(g=><option key={g.code} value={g.nom}>{g.nom}</option>)}</select></label><label>Délégation<select value={v.delegation} onChange={e=>update('delegation',e.target.value)}><option value="">À établir</option>{lieux.delegations(lieux.gouvernorats.find(g=>g.nom===v.gouvernorat)?.code).map(d=><option key={d.code} value={d.nom}>{d.nom}</option>)}</select></label><div className="bb-section-coordinates">{(['lat','lng'] as const).map(key=><label key={key}>{key==='lat'?'Latitude':'Longitude'}<input required type="number" step="any" min={key==='lat'?30:7} max={key==='lat'?38:13} value={v[key]} onChange={e=>update(key,e.target.value)}/></label>)}</div></>}
  {(p.section==='services'||p.section==='roads')&&<>{loadError?<p role="alert">{loadError} <button type="button" onClick={()=>{setLoadError('');setRetry(n=>n+1)}}>Réessayer</button></p>:options===null?<p role="status">Chargement du catalogue…</p>:<div className="bb-section-options">{[...new Set([...options,...(p.section==='services'?initial.services:initial.roadLinks?.map(r=>r.code)??[])])].map(code=>p.section==='services'?<label key={code} className="bb-section-choice"><input type="checkbox" checked={v.services.includes(code)} onChange={e=>update('services',e.target.checked?[...v.services,code]:v.services.filter(s=>s!==code))}/>{SERVICE_LABELS[code]??code}</label>:<div key={code} className="bb-section-road"><label className="bb-section-choice"><input type="checkbox" checked={v.roadLinks.some(r=>r.code===code)} onChange={e=>update('roadLinks',e.target.checked?[...v.roadLinks,{code,relation:'NEARBY'}]:v.roadLinks.filter(r=>r.code!==code))}/>{code}</label>{v.roadLinks.some(r=>r.code===code)&&<select aria-label={`Rattachement ${code}`} value={v.roadLinks.find(r=>r.code===code)?.relation} onChange={e=>update('roadLinks',v.roadLinks.map(r=>r.code===code?{...r,relation:e.target.value as typeof r.relation}:r))}>{Object.entries(ROAD_RELATIONS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>}</div>)}</div>}</>}
  {(closure||partialServices)&&<label className="bb-section-choice bb-section-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{closure?'Je confirme la fermeture de cette station.':'Je confirme cet inventaire complet : les services non cochés seront considérés absents.'}</label>}
  {error&&<p role="alert" className="bb-overview-error">{error}</p>}
  <div className="bb-inline-actions"><Button size="sm" type="submit" disabled={saving||((p.section==='services'||p.section==='roads')&&(options===null||Boolean(loadError)))}><Save aria-hidden/>{saving?'Enregistrement…':'Enregistrer'}</Button><Button type="button" size="sm" variant="ghost" disabled={saving} onClick={()=>p.onActive(null)}><X aria-hidden/>Annuler</Button></div>
 </fieldset></form>
}
