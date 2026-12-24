'use client'
import {stationTrafficLabel,stationHoursLabel} from '@/lib/station-source'
import {StationSituation} from './station-situation'
import {positionApprochee} from '@/lib/proximite-stations'
import {detailClasse,libelleClasse} from '@/lib/station-classification'
import {StationSourceInfo} from './station-source-info'
import {StationAdministrativeArea} from './station-administrative-area'
import {useEffect,useState} from 'react'
import dynamic from 'next/dynamic'
import {Clock,MapPin,Pencil,ShieldCheck} from 'lucide-react'
import type {StationDTO,StationDetail} from '@/lib/types'
import {STATUS_LABELS} from '@/lib/types'
import {ROAD_RELATIONS} from '@/lib/station-roads'
import {Button} from '@/components/ui/button'
import {StationSectionEditor} from './station-section-editor'
import type {StationSection} from '@/lib/station-section-edit'
import {BrandLogo} from '@/components/shell/brand-logo'
import {ServiceChips} from './service-chip'
import {formatDateFr} from './station-utils'
import {toast} from 'sonner'
const MiniMap=dynamic(()=>import('./station-mini-map'),{ssr:false,loading:()=> <div className="bb-mini-map-loading" role="status">Chargement du plan…</div>})
type Props={station:StationDTO;canEdit:boolean;onEdit:(station:StationDTO)=>void;onSaved:(station:StationDTO,created:boolean)=>void;onLocate:(code:string)=>void;onDrawer:(id:string)=>void}
export function StationOverview(p:Props){
 const [loaded,setLoaded]=useState<StationDetail|null>(null)
 const [error,setError]=useState('')
 const [revision,setRevision]=useState(0)
 const [active,setActive]=useState<StationSection|null>(null)
 useEffect(()=>{const ctrl=new AbortController();fetch(`/api/stations/${encodeURIComponent(p.station.id)}`,{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('La fiche ne peut pas être chargée.');return r.json() as Promise<StationDetail>}).then(data=>{setLoaded(data);setError('')}).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>ctrl.abort()},[p.station.id,p.station.editVersion,revision])
 const detail=loaded?.station.id===p.station.id?loaded:null
 const s=detail?.station??p.station
 const editorProps={station:s,canEdit:p.canEdit,active,onActive:setActive,onSaved:(station:StationDTO)=>{setLoaded(old=>old?{...old,station}:null);p.onSaved(station,false);setRevision(v=>v+1);toast.success('Rubrique enregistrée dans votre espace.')}}
 return <div className="bb-station-overview">
  <StationSourceInfo station={s}/>
  <div className="bb-overview-heading"><div><BrandLogo slug={s.brandSlug} name={s.brandName} decorative/><span><strong>{s.name}</strong><small>{s.code} · {s.brandName}</small></span></div><div><Button variant="outline" size="sm" onClick={()=>p.onDrawer(s.id)}>Dossier complet</Button>{p.canEdit&&<Button variant="outline" size="sm" onClick={()=>p.onEdit(s)}><Pencil aria-hidden/>Modifier la fiche</Button>}</div></div>
  {error&&<p role="alert" className="bb-overview-error">{error} <button type="button" onClick={()=>setRevision(v=>v+1)}>Réessayer</button></p>}
  <div className="bb-overview-panels">
   <section className="bb-overview-panel bb-overview-operation"><StationSectionEditor {...editorProps} section="operation" title={<><Clock aria-hidden/>Exploitation & services</>} label="l’exploitation"><div className="bb-overview-metrics"><div><small>Statut</small><strong>{STATUS_LABELS[s.status]}</strong></div><div><small>Trafic du référentiel</small><strong>{stationTrafficLabel(s)}</strong></div></div></StationSectionEditor>
    <StationSectionEditor {...editorProps} section="hours" heading="h4" title="Horaires" label="les horaires"><p>{stationHoursLabel(s)}</p></StationSectionEditor>
    <StationSectionEditor {...editorProps} section="services" heading="h4" title={`Services (${s.services.length})`} label="les services"><ServiceChips services={s.services} max={99} showLabels/></StationSectionEditor>
    <h4>Réputation</h4><p>{s.reviewsCount?`${s.rating.toFixed(1).replace('.',',')} / 5 · ${s.reviewsCount} avis`:'Aucun avis collecté'}</p><small>Les avis détaillés restent soumis à vos droits et au périmètre de l’enseigne.</small>
   </section>
   <section className="bb-overview-panel bb-overview-identity"><StationSectionEditor {...editorProps} section="identity" title={<><ShieldCheck aria-hidden/>Identité & référence</>} label="l’identité et la référence"><dl><dt>Classe</dt><dd title={detailClasse(s)}>{libelleClasse(s)}{s.classification?.provisoire&&<small className="text-muted-foreground"> provisoire</small>}</dd><dt>District</dt><dd>{detail?.district??'Chargement…'}</dd><dt>Gouvernorat / Délégation</dt><dd>{s.gouvernorat} · {s.delegation||'Non renseignée'}</dd><dt>Adresse</dt><dd>{s.address||'Non renseignée'}</dd><dt>Situation</dt><dd><StationSituation station={s}/></dd><dt>Vérification</dt><dd>{formatDateFr(s.lastVerified)} · {s.verifiedBy||'Source non renseignée'}</dd></dl><StationAdministrativeArea lat={s.lat} lng={s.lng}/></StationSectionEditor><StationSectionEditor {...editorProps} section="roads" heading="h4" title="Réseau routier" label="le réseau routier">{s.roadLinks?.length?<ul>{s.roadLinks.map(link=><li key={link.code}><strong>{link.code}</strong> · {ROAD_RELATIONS[link.relation]}</li>)}</ul>:<p>Rattachement non renseigné.</p>}</StationSectionEditor><small>Les personnalisations restent privées à votre enseigne. Les données sources restent à confirmer sur le terrain.</small></section>
   <section className="bb-overview-panel bb-overview-spatial"><h3><MapPin aria-hidden/>Environnement territorial</h3>{detail?<MiniMap station={s} nearby={detail.nearby}/>:<div className="bb-mini-map-loading" role="status">Chargement des proximités…</div>}<div className="bb-overview-nearby">{detail?.nearby.map(row=><button type="button" key={row.id} onClick={()=>p.onLocate(row.code)}><span>{row.name}</span><strong>{row.distanceKm<1?`${Math.round(row.distanceKm*1000)} m`:`${row.distanceKm.toFixed(1).replace('.',',')} km`}</strong></button>)}</div><small>{positionApprochee(s)?'Position à relever : aucune distance n’est calculée depuis cette station.':'Jusqu’à six stations recensées, hors fermetures, projets et positions à relever, à moins de 40 km. Distances directes.'}</small></section>
  </div>
 </div>
}
