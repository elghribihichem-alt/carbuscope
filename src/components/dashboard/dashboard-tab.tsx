'use client'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import dynamic from 'next/dynamic'
import {Building2,MapPin,PieChart,Gauge,BellRing,RefreshCw,ArrowRight,ShieldCheck,Info,ClipboardCheck} from 'lucide-react'
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card'
import {Button} from '@/components/ui/button'
import {Badge} from '@/components/ui/badge'
import {KpiCard} from '@/components/shell/kpi-card'
import {TabSkeleton,ErrorState} from '@/components/shell/loading'
import {useAppStore} from '@/store/app-store'
import {dashboardSnapshot,type DashboardWorkspace} from '@/lib/dashboard-snapshot'
import {cleGouvStation,nomGouvStation} from '@/lib/territoire/station'
import {WATCH_TYPES} from '@/lib/watch-workspace'
import {num,pct} from '@/lib/chart'
import {GouvBarChart} from './dashboard-charts'
import {PresenceChart,StatusChart,ServicesCoverage} from './network-charts'
import './dashboard.css'

const NetworkMap=dynamic(()=>import('@/components/map/osm-map').then(m=>m.OSMMap),{ssr:false,loading:()=> <div className="bd-empty">Chargement de la carte…</div>})
const stamp=(iso:string)=>new Date(iso).toLocaleString('fr-FR',{timeZone:'Africa/Tunis',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})
const gaps=[['coordinates','Coordonnées à contrôler','Points écartés de la carte'],['territory','Territoire à compléter','Gouvernorat ou délégation manquant'],['address','Adresses à compléter','Adresses absentes ou non documentées'],['status','États à renseigner','État inconnu, sans déduction automatique'],['services','Services à documenter','Inventaire incomplet, pas une absence de services'],['roads','Axes à rattacher','Sans rattachement au réseau routier']] as const

export function DashboardTab({view='territory'}:{view?:'territory'|'activity'}){
 const {session,brandSlug,setTab,setFocusStation}=useAppStore()
 const identity=session?.id+':'+session?.matrix?.revision
 const [data,setData]=useState<DashboardWorkspace|null>(null),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(false),[governorate,setGovernorate]=useState('all'),[days,setDays]=useState(90)
 const request=useRef<AbortController|null>(null)
 const load=useCallback(async()=>{
  request.current?.abort();const controller=new AbortController();request.current=controller;setLoading(true)
  try{const response=await fetch('/api/stats/dashboard-workspace',{signal:controller.signal,cache:'no-store'});if(!response.ok)throw new Error('Le tableau de bord n’a pas pu être actualisé. Vérifiez votre accès ou réessayez.');const value=await response.json() as DashboardWorkspace;if(!controller.signal.aborted){setData(value);setError(null)}}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Chargement impossible.')}finally{if(!controller.signal.aborted)setLoading(false)}
 },[])
 useEffect(()=>{const t=setTimeout(()=>{setData(null);setGovernorate('all');void load()},0);return()=>{clearTimeout(t);request.current?.abort()}},[load,identity,brandSlug])
 const current=data?.sessionKey===identity&&data.brand===brandSlug?data:null
 const options=useMemo(()=>{const names=new Map<string,string>();for(const s of current?.stations??[])names.set(cleGouvStation(s),nomGouvStation(s).trim()||'Non renseigné');return [...names].sort((a,b)=>a[1].localeCompare(b[1],'fr'))},[current])
 const snapshot=useMemo(()=>current?dashboardSnapshot(current,governorate,days):null,[current,governorate,days])
 if(error&&!current)return <ErrorState message={error} retry={()=>void load()}/>
 if(!current||!snapshot)return <TabSkeleton title="Chargement du tableau de bord…"/>
 const s=snapshot,brandName=current.brandName
 const ownGovs=new Set(s.mine.map(station=>cleGouvStation(station)).filter(key=>key!=='__unknown__')).size
 const feed=s.events.filter(e=>e.treatment!=='CLOSED').slice(0,5)
 const chartHeader=(title:string,description:string)=><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
 const goStations=()=>setTab('stations')
 const quality=<><div className="bd-section-heading"><div><h2>Fiabiliser votre réseau</h2><p>{num(s.mine.length)} stations {brandName} · les contrôles ci-dessous peuvent concerner une même station.</p></div>{current.permissions.stations&&<Button variant="outline" size="sm" onClick={goStations}>Ouvrir le référentiel<ArrowRight className="h-3.5 w-3.5"/></Button>}</div><div className="bd-quality" aria-label="Complétude du réseau de votre enseigne">{gaps.map(([key,label,description])=><div className="bd-quality-item" key={key}><strong>{num(s.ownMissing[key])}</strong><span>{label}</span><small>{description}</small></div>)}</div></>
 const signals=<Card className="min-w-0"><CardHeader><div className="bd-section-heading"><div><CardTitle>Alertes et veille documentée</CardTitle><CardDescription>{current.watchAvailable?`Observations des ${days} derniers jours · espace privé ${brandName}`:'Accès à la veille non activé pour votre profil.'}</CardDescription></div>{current.permissions.watch&&<Button size="sm" variant="ghost" onClick={()=>setTab('veille')} aria-label="Ouvrir Veille et réputation"><ArrowRight className="h-4 w-4"/></Button>}</div></CardHeader><CardContent>{current.watchAvailable?<><div className="bd-priority-strip"><span><b>{s.pending}</b> à vérifier</span><span><b>{s.openConfirmed}</b> confirmées en suivi</span><span><b>{s.priority}</b> prioritaires</span></div><ul className="bd-feed" aria-label="Alertes et observations documentées">{feed.map(e=><li key={e.id}><div className="bd-feed-tags"><Badge variant="outline">{e.verification==='SUBMITTED'?'À vérifier':'Confirmé'}{e.priority==='HIGH'?' · Prioritaire':''}</Badge><time dateTime={e.observedAt}>{stamp(e.observedAt)}</time></div><p>{e.title}</p><small>{e.governorate} · {WATCH_TYPES[e.type as keyof typeof WATCH_TYPES]??e.type}</small></li>)}{!feed.length&&<li className="bd-empty">Aucune observation ouverte sur ce périmètre et cette période. Cela ne signifie pas une absence de changement sur le terrain.</li>}</ul></>:<div className="bd-empty"><ShieldCheck className="mx-auto mb-2 h-6 w-6"/>La Matrice protège les informations de veille de votre enseigne.</div>}</CardContent></Card>
 return <div className="space-y-4 bb-dashboard-content" aria-busy={loading}>
  <div className="bd-toolbar"><div><strong>{brandName} · votre réseau en perspective</strong><p>{current.scope} · {num(s.stations.length)} stations dans la sélection</p></div><div className="bd-filters"><label>Territoire<select aria-label="Territoire du tableau de bord" value={governorate} onChange={e=>setGovernorate(e.target.value)}><option value="all">Tous les gouvernorats</option>{options.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>{current.watchAvailable&&<label>Période de veille<select aria-label="Période de veille" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 derniers jours</option><option value={90}>90 derniers jours</option><option value={365}>12 derniers mois</option></select></label>}<Button size="sm" variant="outline" onClick={()=>void load()} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading?'animate-spin':''}`}/>{loading?'Actualisation…':'Actualiser'}</Button></div></div>
  {error&&<div role="alert" className="bd-error">{error} Les chiffres affichés proviennent de la dernière actualisation réussie.</div>}
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="Indicateurs du tableau de bord"><KpiCard label="Mon réseau" value={num(s.mine.length)} sub={`${ownGovs} gouvernorat${ownGovs>1?'s':''} renseigné${ownGovs>1?'s':''}`} icon={Building2} tone="success"/><KpiCard label="Autres enseignes" value={num(s.rivals.length)} sub={`${s.brands.filter(b=>b.slug!==current.brand).length} enseignes présentes dans la sélection`} icon={MapPin}/><KpiCard label="Présence dans le référentiel" value={s.presencePct===null?'—':pct(s.presencePct)} sub="Part du nombre de stations, sans estimation des ventes" icon={PieChart} tone="info"/><KpiCard label="Trafic renseigné moyen" value={s.trafficMean===null?'—':num(s.trafficMean)} sub={`${s.trafficKnown}/${s.mine.length} stations documentées · véh./jour`} icon={Gauge}/><KpiCard label="Observations à vérifier" value={current.watchAvailable?num(s.pending):'—'} sub={current.watchAvailable?`${days} derniers jours · périmètre sélectionné`:'Accès soumis à votre Matrice'} icon={BellRing} tone="warning"/></div>
  {view==='territory'?<>
   <div className="bd-section-heading"><div><h2>Lire le réseau</h2><p>Le même territoire pour tous les graphiques et la carte.</p></div>{current.permissions.competition&&<Button size="sm" variant="ghost" onClick={()=>setTab('competition')}>Approfondir la concurrence<ArrowRight className="h-3.5 w-3.5"/></Button>}</div>
   {!s.stations.length?<Card><CardContent className="bd-empty">Aucune station dans votre périmètre actuel.</CardContent></Card>:<div className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-label="Graphiques du réseau">
    <Card className="min-w-0">{chartHeader('Répartition territoriale','Nombre de stations · les 12 gouvernorats les plus représentés')}<CardContent><GouvBarChart rows={s.governorates} brandName={brandName}/></CardContent></Card>
    <Card className="min-w-0">{chartHeader('Présence des enseignes','Répartition du référentiel sélectionné · votre enseigne mise en évidence')}<CardContent><PresenceChart data={s} brand={current.brand}/></CardContent></Card>
    <Card className="min-w-0">{chartHeader('Services documentés','Taux d’équipement parmi les stations renseignées pour chaque service')}<CardContent><ServicesCoverage data={s} brandName={brandName}/><p className="bd-snapshot-footer mt-3">Équipées / documentées. Les stations sans information restent hors du dénominateur. Les deux bases peuvent être différentes.</p></CardContent></Card>
    <Card className="min-w-0">{chartHeader('État du réseau','Actives, projets, rénovations et fermetures · les états inconnus restent visibles')}<CardContent><StatusChart data={s} brandName={brandName}/></CardContent></Card>
   </div>}
   <div className="bd-notice"><Info className="h-4 w-4 shrink-0"/><span>Photographie du référentiel accessible, pas un recensement exhaustif ni une part de marché en volume. Aucune évolution historique n’est déduite des imports.</span></div>
   {quality}
   <div className="bd-section-heading"><div><h2>Le terrain et les signaux</h2><p>Localiser le réseau, puis examiner les observations.</p></div></div>
   <div className="grid grid-cols-1 gap-4 xl:grid-cols-3" data-dashboard-bottom>
    <Card className="min-w-0 overflow-hidden xl:col-span-2">{chartHeader('Empreinte territoriale',`${num(s.located.length)} stations localisables sur ${num(s.stations.length)} · coordonnées manquantes ou hors cadre exclues`)}<CardContent className="p-0"><div className="bd-map">{s.located.length?<NetworkMap stations={s.located} ownBrandSlug={current.brand} fitTo={s.located} stationLogos layers={{stations:true,roads:false,traffic:false,projects:false}} onViewDetail={current.permissions.stations?station=>{setFocusStation(station.code);setTab('map')}:undefined}/>:<div className="bd-empty">Aucune station localisable dans cette sélection.</div>}</div></CardContent></Card>
    {signals}
   </div>
  </>:<>
   {quality}
   <div className="grid grid-cols-1 gap-4 xl:grid-cols-3"><Card className="min-w-0 xl:col-span-2">{chartHeader('Couverture des informations de mon réseau','Une information non renseignée reste distincte d’une absence constatée.')}<CardContent><table className="bd-quality-table"><thead><tr><th>Information</th><th>Renseignées</th><th>À compléter</th><th>Couverture</th></tr></thead><tbody>{gaps.map(([key,label])=>{const count=s.mine.length-s.ownMissing[key];return <tr key={key}><td>{label.replace(' à contrôler','').replace(' à compléter','').replace(' à renseigner','').replace(' à documenter','').replace(' à rattacher','')}</td><td>{num(count)}</td><td>{num(s.ownMissing[key])}</td><td>{s.mine.length?pct(count/s.mine.length*100):'—'}</td></tr>})}</tbody></table><div className="bd-notice mt-4"><ClipboardCheck className="h-4 w-4 shrink-0"/>La complétude décrit la présence d’une information ; elle ne certifie pas sa vérification sur le terrain.</div></CardContent></Card>{signals}</div>
  </>}
  <p className="bd-snapshot-footer"><ShieldCheck className="mr-1 inline h-3 w-3"/>Actualisé le {stamp(current.generatedAt)} · données et personnalisations de votre enseigne · respect du périmètre Matrice. La période sélectionnée s’applique uniquement à la veille, les stations représentent l’état actuel.</p>
 </div>
}
