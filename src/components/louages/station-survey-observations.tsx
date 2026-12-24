'use client'
import {useEffect,useState,useMemo} from 'react'
import type {ValidatedLouageSurvey} from '@/lib/missions-v2/louage-surveys'
import styles from './station-diagnostic.module.css'
export type SurveyPage={stationId:string;records:ValidatedLouageSurvey[];unavailable:number;hasMore:boolean;nextCursor:string|null;loadedAt:string}
const n=(value:number|null,digits=1)=>value===null?'—':value.toLocaleString('fr-TN',{maximumFractionDigits:digits})
const labels:Record<string,string>={station:'Station observée',brand:'Autre station de la même enseigne',other:'Autre enseigne / autre fréquence ou motif',variable:'Variable / sans préférence',unknown:'Non-réponses',access:'Proximité / accès',wait:'Attente',service:'Accueil / services',habit:'Habitude',agreement:'Accord commercial',daily:'Quotidienne',weekly:'Plusieurs fois par semaine'}
export function StationSurveyObservations({stationId,canRead,onLoaded}:{stationId:string;canRead:boolean;onLoaded:(stationId:string,page:SurveyPage)=>void}){
 const [pages,setPages]=useState<Record<string,SurveyPage>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[cursor,setCursor]=useState<string|null>(null)
 const data=useMemo(()=>{const values=Object.values(pages);return values.length?{...values[values.length-1],records:[...new Map(values.flatMap(page=>page.records).map(row=>[row.visitId,row])).values()],unavailable:values.reduce((sum,page)=>sum+page.unavailable,0)}:null},[pages])
 useEffect(()=>{
  if(!canRead)return
  const controller=new AbortController()
  fetch('/api/calculations/louages/observations?stationId='+encodeURIComponent(stationId)+(cursor?'&cursor='+encodeURIComponent(cursor):''),{signal:controller.signal,cache:'no-store'}).then(async response=>{
   const body=await response.json();if(!response.ok)throw Error(body.error??'Observations indisponibles.');return body as SurveyPage
  }).then(page=>{if(controller.signal.aborted)return;setPages(old=>({...old,[cursor??'first']:page}));setError('');setBusy(false)}).catch(cause=>{if(!controller.signal.aborted){setError(cause instanceof Error?cause.message:'Observations indisponibles.');setBusy(false)}})
  return()=>controller.abort()
 },[stationId,canRead,cursor,revision])
 useEffect(()=>{if(data)onLoaded(stationId,data)},[data,stationId,onLoaded])
 const overlap=data?.records.some((a,i,rows)=>rows.slice(i+1).some(b=>a.kind===b.kind&&(a.start<b.end&&b.start<a.end||a.kind==='DRIVERS'&&a.batch===b.batch)))??false
 const distribution=(values:Record<string,number>|null,sample:number|null,otherLabel:string)=>values&&<dl>{Object.entries(values).map(([key,value])=><div key={key}><dt>{key==='other'?otherLabel:labels[key]??key}</dt><dd>{n(value,0)} / {n(sample,0)}{sample&&sample>0?' · '+n(value/sample*100)+' %':''}</dd></div>)}</dl>
 return <section className={styles.observations} aria-label="Recueils louages validés"><h4>Recueils terrain validés · périmètre privé du tenant</h4>
  {!canRead?<p>La consultation demande l’accès Missions et une habilitation sur les rapports concernés.</p>:<>
   {error&&<p role="alert" className={styles.warning}>{error} <button type="button" onClick={()=>{setBusy(true);setRevision(value=>value+1)}}>Réessayer les recueils</button></p>}
   {!data&&!error&&<p role="status">Chargement des recueils validés accessibles…</p>}
   {data&&!data.records.length&&<p>Aucun recueil quantitatif accessible dans cette page. Les rapports envoyés ou en brouillon ne sont pas intégrés.</p>}
   {overlap&&<p className={styles.warning}>Des créneaux se chevauchent ou un lot de questionnaires réapparaît. Examinez leur provenance ; aucun total commun n’est calculé.</p>}
   {data?.records.map(row=><details key={row.visitId} className={styles.surveyRecord}><summary>{row.kind==='STATION'?'Comptage en station':'Habitudes des chauffeurs'} · {row.start.replace('T',' ')} → {row.end.replace('T',' ')}</summary><p>{row.campaignTitle} · validé le {new Date(row.reviewedAt).toLocaleString('fr-FR')}</p><p>Méthode : {row.protocol}</p>
    {row.kind==='STATION'?<dl><div><dt>Entrées / ravitaillements</dt><dd>{n(row.entries,0)} / {n(row.fuelings,0)}</dd></div><div><dt>Véhicules distincts déclarés</dt><dd>{n(row.distinctVehicles,0)}</dd></div><div><dt>Entrées avec ravitaillement</dt><dd>{n(row.conversionPercent)} %</dd></div><div><dt>Litres documentés</dt><dd>{n(row.documentedLitres)} L</dd></div><div><dt>Source des volumes</dt><dd>{{REGISTER:'Registre',RECEIPTS:'Tickets / justificatifs',DISPENSER:'Relevé de distribution',NONE:'Aucun volume disponible'}[row.volumeSource??'']??'Non renseignée'}</dd></div><div><dt>Ravitaillements avec litres relevés</dt><dd>{n(row.documentedFuelings,0)} / {n(row.fuelings,0)} · {n(row.volumeCoveragePercent)} %</dd></div><div><dt>Moyenne sur volumes documentés</dt><dd>{n(row.meanDocumentedLitres)} L</dd></div><div><dt>Attente moyenne observée</dt><dd>{n(row.waitingMinutes)} min</dd></div></dl>:<><p>Lot {row.batch} · {n(row.sample,0)} chauffeurs interrogés dans ce recueil.</p><h5>Station / enseigne habituelle</h5>{distribution(row.usual,row.sample,'Autre enseigne')}<h5>Motif principal</h5>{distribution(row.reasons,row.sample,'Autre motif')}<h5>Fréquence d’approvisionnement</h5>{distribution(row.frequency,row.sample,'Autre fréquence')}</>}
    {row.kind==='STATION'&&<p>Accès constaté : {{EASY:'praticable',DIFFICULT:'détour / difficulté',INACCESSIBLE:'impraticable'}[row.access??'']??'non observé'}. Services et difficultés : {row.services??'non renseignés'}.</p>}
   </details>)}
   {data&&data.unavailable>0&&<p className={styles.warning}>{data.unavailable} recueil(s) non exploitable(s) écarté(s) de cette lecture.</p>}
   {data?.hasMore&&<button type="button" disabled={busy} onClick={()=>{setBusy(true);setCursor(data.nextCursor)}}>Charger les recueils suivants</button>}
   {data&&<p className={styles.caption}>Chaque créneau et échantillon reste séparé. Les taux décrivent les observations recueillies ; ils ne mesurent pas une part de marché et ne modifient pas les flux simulés.</p>}
  </>}
 </section>
}
