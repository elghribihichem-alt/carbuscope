'use client'
import {useEffect,useMemo,useState,type ReactNode} from 'react'
import dynamic from 'next/dynamic'
import {ArrowDownToLine,Check,Plus,ChevronLeft,ChevronRight,Crosshair,Eye,GitCompareArrows,Loader2,Minus,ShieldCheck,X} from 'lucide-react'
import {toast} from 'sonner'
import type {StationDTO} from '@/lib/types'
import {comparisonRows,MAX_COMPARE_STATIONS,type ComparisonRow,type ServiceComparisonRow} from '@/lib/station-comparison'
import {BrandLogo} from '@/components/shell/brand-logo'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog'
import {lireComparaison} from '@/lib/lecture-comparaison'
import {positionExploitable,type ProximiteStation} from '@/lib/proximite-stations'
import {casseNomStation} from '@/lib/libelles-station'
const MiniMap=dynamic(()=>import('./station-mini-map'),{ssr:false,loading:()=><div className="bb-compare-map-loading">Chargement de la carte…</div>})
export {MAX_COMPARE_STATIONS} from '@/lib/station-comparison'
const TABS=[{id:'lecture',label:'Lecture'},{id:'summary',label:'Synthèse'},{id:'services',label:'Services'},{id:'provenance',label:'Sources & qualité'}] as const
const PAGE_SIZE=8
type Tab=typeof TABS[number]['id']
type Props={open:boolean;stations:StationDTO[];onClose:()=>void;onOpenDetail:(id:string)=>void;onLocate?:(code:string)=>void;onRemove?:(s:StationDTO)=>void;canExport?:boolean
 /** Lecture enrichie (13 déc. 2026) : tout le référentiel chargé, sa proximité, l'espace connecté et l'ajout d'une station. */
 reseau?:StationDTO[]|null;proximites?:Map<string,ProximiteStation>;espace?:{slug:string;nom:string};auteur?:string;onAdd?:(s:StationDTO)=>void}
export function StationCompareDialog({open,stations,onClose,onOpenDetail,onLocate,onRemove,canExport=false,reseau=null,proximites,espace,auteur,onAdd}:Props){
 const [tab,setTab]=useState<Tab>('lecture')
 const [populations,setPopulations]=useState<Record<string,number>|null>(null)
 useEffect(()=>{if(!open||populations)return;const c=new AbortController();fetch('/api/geography/population',{signal:c.signal}).then(r=>r.ok?r.json():null).then(j=>{if(j?.populations)setPopulations(j.populations)}).catch(()=>{});return()=>c.abort()},[open,populations])
 const reference=espace??{slug:stations[0]?.brandSlug??'',nom:stations[0]?.brandName??''}
 const lecture=useMemo(()=>stations.length?lireComparaison(stations,reseau??stations,reference,populations,proximites):null,[stations,reseau,reference.slug,populations,proximites])
 const voisinsCarte=useMemo(()=>{if(!reseau)return [] as StationDTO[];const r=Math.PI/180,d=(a:StationDTO,b:StationDTO)=>{const dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r,h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(h)))};const sit=stations.filter(positionExploitable);return reseau.filter(v=>positionExploitable(v)&&!stations.some(s=>s.id===v.id)&&sit.some(s=>s.brandSlug!==v.brandSlug&&d(s,v)<=2))},[stations,reseau]),[differences,setDifferences]=useState(false),[page,setPage]=useState(0),[exporting,setExporting]=useState(false)
 const model=comparisonRows(stations),services=differences?model.services.filter(s=>s.documentedDifference):model.services,pages=Math.max(1,Math.ceil(services.length/PAGE_SIZE)),safePage=Math.min(page,pages-1)
 const rows:ComparisonRow[]=tab==='lecture'?(lecture?.lignes.map((l,i)=>({key:`lecture-${i}`,label:`${l.groupe} · ${l.libelle}`,values:l.valeurs}))??[]):tab==='summary'?model.summary:tab==='provenance'?model.provenance:services.slice(safePage*PAGE_SIZE,(safePage+1)*PAGE_SIZE)
 const valid=stations.length>=2&&stations.length<=MAX_COMPARE_STATIONS
 async function downloadPdf(){
  if(!canExport||exporting||!valid)return
  setExporting(true)
  try{
   // Rapport enrichi, généré dans le navigateur (constats, lecture, carte, services, sources).
   const {telechargerComparaison}=await import('@/lib/comparateur-pdf')
   const r=await telechargerComparaison({stations,reseau:reseau??stations,auteur:auteur??'Utilisateur',espace:reference})
   toast.success(`Comparaison exportée en PDF paysage · ${r.sizeKb} Ko`)
  }catch(e){toast.error(e instanceof Error?e.message:'Export impossible.')}finally{setExporting(false)}
 }
 function renderValue(row:ComparisonRow,i:number):ReactNode{
  if(tab!=='services')return <span data-missing={/^(Non renseign|Aucun avis|À classer)/.test(row.values[i])}>{row.values[i]}</span>
  const state=(row as ServiceComparisonRow).states[i]
  return <span className="bb-compare-service-state" data-state={state}>{state==='yes'?<Check aria-hidden/>:state==='no'?<Minus aria-hidden/>:<span aria-hidden>?</span>}<span>{state==='yes'?'Oui':state==='no'?'Non':'Non renseigné'}</span></span>
 }
 if(!stations.length)return null
 return <Dialog open={open} onOpenChange={v=>{if(!v)onClose()}}><DialogContent className="bb-compare-dialog" showCloseButton={false} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){e.preventDefault();e.stopPropagation();void downloadPdf()}}}>
  <DialogHeader className="bb-compare-heading"><div><p className="bb-compare-eyebrow"><GitCompareArrows aria-hidden/>LECTURE DU RÉSEAU</p><DialogTitle>Comparateur de stations <span>{stations.length}/{MAX_COMPARE_STATIONS}</span></DialogTitle><DialogDescription>Les mêmes critères, côte à côte. Les informations manquantes restent visibles.</DialogDescription></div><div className="bb-compare-heading-actions"><Button variant="outline" disabled={!canExport||!valid||exporting} onClick={()=>void downloadPdf()} title={canExport?'Synthèse, tous les services et sources, en PDF paysage.':'Votre profil ne permet pas cet export.'}>{exporting?<Loader2 className="animate-spin" aria-hidden/>:<ArrowDownToLine aria-hidden/>}PDF complet · paysage</Button><button type="button" onClick={onClose} className="bb-compare-close" aria-label="Fermer le comparateur"><X aria-hidden/></button></div></DialogHeader>
  <div className="bb-compare-toolbar"><div role="tablist" aria-label="Vues du comparateur" onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const i=TABS.findIndex(t=>t.id===tab),n=TABS.length,next=TABS[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:-1)+n)%n].id;setTab(next);requestAnimationFrame(()=>document.getElementById(`compare-tab-${next}`)?.focus())}}}>{TABS.map(t=><button key={t.id} id={`compare-tab-${t.id}`} role="tab" type="button" aria-selected={tab===t.id} aria-controls="compare-panel" tabIndex={tab===t.id?0:-1} onClick={()=>setTab(t.id)}>{t.label}{t.id==='services'&&<span>{model.services.length}</span>}</button>)}</div>{tab==='services'&&<label className="bb-compare-differences"><input type="checkbox" checked={differences} onChange={e=>{setDifferences(e.target.checked);setPage(0)}}/>Écarts documentés uniquement</label>}</div>
  <div className="bb-compare-body" id="compare-panel" role="tabpanel" aria-labelledby={`compare-tab-${tab}`} tabIndex={0}>
   {valid&&tab==='lecture'&&lecture&&<div className="bb-compare-lecture"><section className="bb-compare-constats" aria-label="Constats"><p className="bb-compare-eyebrow">CE QU’IL FAUT RETENIR</p>{lecture.constats.length?<ul>{lecture.constats.map((c,i)=><li key={i} data-ton={c.ton}>{c.texte}</li>)}</ul>:<p>Aucun écart marquant entre les stations comparées.</p>}</section><section className="bb-compare-map" aria-label="Carte commune">{stations.some(positionExploitable)?<MiniMap station={stations.filter(positionExploitable)[0]} nearby={[...stations.filter(positionExploitable).slice(1),...voisinsCarte]} sansSelection/>:<p>Aucune position exploitable.</p>}<small>Stations comparées et concurrents à moins de 2 km ({voisinsCarte.length}).</small></section></div>}
   {!valid?<p className="bb-compare-empty" role="status">Sélectionnez entre deux et six stations pour comparer leurs fiches.</p>:<div className="bb-compare-table-wrap"><table className="bb-compare-table" aria-label={tab==='services'?'Comparaison des services':tab==='provenance'?'Comparaison des sources et de la qualité':'Comparaison des stations'}><colgroup><col className="bb-compare-label-col"/>{stations.map(s=><col key={s.id}/>)}{tab==='lecture'&&<col className="bb-compare-moyenne-col"/>}</colgroup><thead><tr><th scope="col">{tab==='lecture'?'Lecture':tab==='services'?'Services renseignés':tab==='provenance'?'Traçabilité':'Critères de comparaison'}</th>{stations.map(s=><th scope="col" key={s.id}><div className="bb-compare-station-brand"><BrandLogo slug={s.brandSlug} name={s.brandName} decorative/><span>{s.brandName}</span>{onRemove&&<button type="button" aria-label={`Retirer ${s.name} du comparateur`} onClick={()=>onRemove(s)}><X aria-hidden/></button>}</div><strong title={s.name}>{s.name}</strong><small>{s.code}</small><div className="bb-compare-station-actions"><button type="button" onClick={()=>onOpenDetail(s.id)} aria-label={`Ouvrir la fiche de ${s.name}`}><Eye aria-hidden/>Fiche</button>{onLocate&&<button type="button" onClick={()=>onLocate(s.code)} aria-label={`Voir ${s.name} sur la carte`}><Crosshair aria-hidden/>Carte</button>}{(()=>{const c=lecture?.proximites.get(s.id)?.concurrent,cible=c&&reseau?.find(x=>x.id===c.id);return onAdd&&cible&&stations.length<MAX_COMPARE_STATIONS&&!stations.some(x=>x.id===cible.id)?<button type="button" onClick={()=>onAdd(cible)} title={`Ajouter ${casseNomStation(cible.name)} (${cible.brandName})`} aria-label={`Ajouter le concurrent le plus proche de ${s.name}`}><Plus aria-hidden/>Concurrent</button>:null})()}</div></th>)}{tab==='lecture'&&<th scope="col" className="bb-compare-moyenne"><strong>Moyenne</strong><small>réseau {lecture?.reference}</small></th>}</tr></thead><tbody>{rows.map(row=><tr key={row.key}><th scope="row">{row.label}{tab==='services'&&(row as ServiceComparisonRow).documentedDifference&&<i title="Présence et absence toutes deux renseignées" aria-label="Écart documenté"/>}</th>{stations.map((s,i)=><td key={s.id}>{renderValue(row,i)}</td>)}{tab==='lecture'&&<td className="bb-compare-moyenne">{lecture?.lignes[Number(row.key.split('-')[1])]?.moyenne??'—'}</td>}</tr>)}{!rows.length&&<tr><td colSpan={stations.length+1} className="bb-compare-empty">{differences?'Aucun écart de présence documenté dans cette sélection. Les données inconnues ne constituent pas des différences.':'Aucun service renseigné dans cette sélection.'}</td></tr>}</tbody></table></div>}
  </div>
  <footer className="bb-compare-footer"><p><ShieldCheck aria-hidden/>{tab==='services'?'Oui : présent · Non : absence renseignée · ? : non renseigné.':tab==='lecture'?'Distances à vol d’oiseau · états non établis comptés comme présents · aucun score de performance déduit.':'Comparaison descriptive · aucun score de performance déduit.'}</p>{tab==='services'&&<div className="bb-compare-pagination"><span>{services.length} services · page {safePage+1}/{pages}</span><button type="button" disabled={safePage===0} onClick={()=>setPage(safePage-1)} aria-label="Services précédents"><ChevronLeft aria-hidden/></button><button type="button" disabled={safePage>=pages-1} onClick={()=>setPage(safePage+1)} aria-label="Services suivants"><ChevronRight aria-hidden/></button></div>}</footer>
 </DialogContent></Dialog>
}
