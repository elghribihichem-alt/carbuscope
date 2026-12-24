'use client'
import {ResponsiveContainer,PieChart,Pie,Cell,Tooltip} from 'recharts'
import {MapPin,ArrowRight} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {tooltipStyle,num,pct} from '@/lib/chart'
import type {dashboardSnapshot} from '@/lib/dashboard-snapshot'
import type {AnalyseTrous} from '@/lib/trous-reseau'
import {codeGouvStation} from '@/lib/territoire/station'
type Snapshot=ReturnType<typeof dashboardSnapshot>

export function PresenceChart({data,brand}:{data:Snapshot;brand:string}){
 return <div className="bd-presence"><div className="bd-donut" role="img" aria-label="Nombre de stations par enseigne dans le périmètre sélectionné"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip contentStyle={tooltipStyle()} formatter={v=>[`${num(Number(v))} stations`,'Référentiel']}/><Pie data={data.brands} dataKey="stations" nameKey="brand" innerRadius="68%" outerRadius="90%" stroke="var(--card)" paddingAngle={2}>{data.brands.map(b=><Cell key={b.slug} fill={b.color}/>)}</Pie></PieChart></ResponsiveContainer><div className="bd-donut-center"><strong>{num(data.stations.length)}</strong><span>stations recensées</span></div></div><ul className="bd-brand-list">{data.brands.map(b=><li key={b.slug} data-own={b.slug===brand}><span className="bd-color" style={{background:b.color}}/><span>{b.brand}{b.slug===brand&&<small>Mon enseigne</small>}</span><b>{num(b.stations)}</b><span>{pct(b.sharePct)}</span></li>)}</ul></div>
}

/** Part de l'enseigne dans chaque gouvernorat, du plus faible au plus fort. Un clic choisit le territoire de la page. */
export function TerritoryPresence({rows,average,selected,onSelect}:{rows:Snapshot['governorates'];average:number|null;selected:string;onSelect:(key:string)=>void}){
 const part=(r:Snapshot['governorates'][number])=>r.total?r.mine/r.total*100:0
 const sorted=[...rows].sort((a,b)=>part(a)-part(b)||b.total-a.total||a.gouvernorat.localeCompare(b.gouvernorat,'fr'))
 return <ul className="bd-territoires">{sorted.map(r=><li key={r.key}><button type="button" aria-pressed={selected===r.key} onClick={()=>onSelect(selected===r.key?'all':r.key)} title={`${r.gouvernorat} : ${num(r.mine)} de vos stations sur ${num(r.total)}`}><span>{r.gouvernorat}</span><span className="bd-territoire-piste" aria-hidden><i style={{width:`${part(r)}%`}}/>{average!==null&&<em style={{left:`${average}%`}}/>}</span><small>{num(r.mine)}/{num(r.total)}</small><strong>{pct(part(r))}</strong></button></li>)}</ul>
}

/** Raccourci vers Concurrence › Trous du réseau : les délégations où l'enseigne est absente, les plus disputées d'abord. */
export function NetworkGaps({analysis,brandName,onOpen}:{analysis:AnalyseTrous;brandName:string;onOpen:(governorate?:string)=>void}){
 const absentes=analysis.lignes.filter(l=>l.situation==='ABSENTE')
 if(analysis.ancreARelever)return <div className="bd-empty">Les positions de {brandName} sont à relever : ses trous du réseau ne peuvent pas encore être lus.</div>
 return <div className="bd-trous"><div className="bd-priority-strip"><span><b>{num(analysis.totaux.ABSENTE)}</b> délégations sans {brandName}</span><span><b>{num(analysis.totaux.DOMINEE)}</b> dominées par la concurrence</span><span><b>{num(analysis.totaux.SEULE)}</b> où {brandName} est seule</span></div>
  {absentes.length?<ul className="bd-trous-liste">{absentes.slice(0,5).map(l=>{const code=codeGouvStation(l.stations[0].station);return <li key={l.cle}><button type="button" onClick={()=>onOpen(code??undefined)}><MapPin aria-hidden/><span><strong>{l.delegation}</strong><small>{l.gouvernorat}{l.plusProche?` · votre station la plus proche à ${l.plusProche.distanceKm.toLocaleString('fr-FR',{maximumFractionDigits:1})} km`:''}</small></span><b>{num(l.concurrents)} concurrente{l.concurrents>1?'s':''}</b></button></li>})}</ul>:<div className="bd-empty">Aucune délégation avec des concurrents et sans vous dans cette sélection.</div>}
  <Button variant="outline" size="sm" onClick={()=>onOpen()}>Voir les trous du réseau<ArrowRight className="h-3.5 w-3.5"/></Button></div>
}
