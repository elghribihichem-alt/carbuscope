'use client'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import dynamic from 'next/dynamic'
import {Building2,MapPin,PieChart,BellRing,RefreshCw,ArrowRight,ShieldCheck,Info} from 'lucide-react'
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card'
import {Button} from '@/components/ui/button'
import {Badge} from '@/components/ui/badge'
import {KpiCard} from '@/components/shell/kpi-card'
import {TabSkeleton,ErrorState} from '@/components/shell/loading'
import {useAppStore} from '@/store/app-store'
import {dashboardSnapshot,type DashboardWorkspace} from '@/lib/dashboard-snapshot'
import {defaultCompetitionFilters,selectCompetitionStations} from '@/lib/competition'
import {analyserTrous} from '@/lib/trous-reseau'
import {positionApprochee} from '@/lib/proximite-stations'
import {cleGouvStation,nomGouvStation} from '@/lib/territoire/station'
import {WATCH_TYPES} from '@/lib/watch-workspace'
import {num,pct} from '@/lib/chart'
import {NetworkGaps,PresenceChart,TerritoryPresence} from './network-charts'
import './dashboard.css'

const NetworkMap=dynamic(()=>import('@/components/map/osm-map').then(m=>m.OSMMap),{ssr:false,loading:()=> <div className="bd-empty">Chargement de la carte…</div>})
const stamp=(iso:string)=>new Date(iso).toLocaleString('fr-FR',{timeZone:'Africa/Tunis',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})

export function DashboardTab(){
 const {session,brandSlug,setTab,setNav,setFocusStation}=useAppStore()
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
 // La présence compare toujours tous les gouvernorats accessibles : le territoire choisi y est seulement surligné.
 const national=useMemo(()=>current?dashboardSnapshot(current):null,[current])
 // Mêmes stations et mêmes règles que Concurrence › Trous du réseau à son ouverture : les deux écrans donnent les mêmes nombres.
 const trous=useMemo(()=>current&&snapshot&&current.permissions.competition?analyserTrous(selectCompetitionStations(snapshot.stations,defaultCompetitionFilters(),current.brand,[]),current.brand,current.stations.filter(s=>s.brandSlug===current.brand)):null,[current,snapshot])
 if(error&&!current)return <ErrorState message={error} retry={()=>void load()}/>
 if(!current||!snapshot||!national)return <TabSkeleton title="Chargement du tableau de bord…"/>
 const s=snapshot,brandName=current.brandName
 const ownGovs=new Set(s.mine.map(station=>cleGouvStation(station)).filter(key=>key!=='__unknown__')).size
 const feed=s.events.filter(e=>e.treatment!=='CLOSED').slice(0,5),approchees=s.located.filter(positionApprochee).length
 const chartHeader=(title:string,description:string)=><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
 const openGaps=(code?:string)=>{setNav('competition-governorate',code??(governorate.startsWith('TN-')?governorate:''));setNav('competition-view','trous');setTab('competition')}
 const signals=<Card className="min-w-0"><CardHeader><div className="bd-section-heading"><div><CardTitle>Alertes et veille documentée</CardTitle><CardDescription>{current.watchAvailable?`Observations des ${days} derniers jours · espace privé ${brandName}`:'Accès à la veille non activé pour votre profil.'}</CardDescription></div>{current.permissions.watch&&<Button size="sm" variant="ghost" onClick={()=>setTab('veille')} aria-label="Ouvrir Veille et réputation"><ArrowRight className="h-4 w-4"/></Button>}</div></CardHeader><CardContent>{current.watchAvailable?<><div className="bd-priority-strip"><span><b>{s.pending}</b> à vérifier</span><span><b>{s.openConfirmed}</b> confirmées en suivi</span><span><b>{s.priority}</b> prioritaires</span></div><ul className="bd-feed" aria-label="Alertes et observations documentées">{feed.map(e=><li key={e.id}><div className="bd-feed-tags"><Badge variant="outline">{e.verification==='SUBMITTED'?'À vérifier':'Confirmé'}{e.priority==='HIGH'?' · Prioritaire':''}</Badge><time dateTime={e.observedAt}>{stamp(e.observedAt)}</time></div><p>{e.title}</p><small>{e.governorate} · {WATCH_TYPES[e.type as keyof typeof WATCH_TYPES]??e.type}</small></li>)}{!feed.length&&<li className="bd-empty">Aucune observation ouverte sur ce périmètre et cette période. Cela ne signifie pas une absence de changement sur le terrain.</li>}</ul></>:<div className="bd-empty"><ShieldCheck className="mx-auto mb-2 h-6 w-6"/>La Matrice protège les informations de veille de votre enseigne.</div>}</CardContent></Card>
 return <div className="space-y-4 bb-dashboard-content" aria-busy={loading}>
  <div className="bd-toolbar"><div><strong>{brandName} · votre réseau en perspective</strong><p>{current.scope} · {num(s.stations.length)} stations dans la sélection</p></div><div className="bd-filters"><label>Territoire<select aria-label="Territoire du tableau de bord" value={governorate} onChange={e=>setGovernorate(e.target.value)}><option value="all">Tous les gouvernorats</option>{options.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>{current.watchAvailable&&<label>Période de veille<select aria-label="Période de veille" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 derniers jours</option><option value={90}>90 derniers jours</option><option value={365}>12 derniers mois</option></select></label>}<Button size="sm" variant="outline" onClick={()=>void load()} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading?'animate-spin':''}`}/>{loading?'Actualisation…':'Actualiser'}</Button></div></div>
  {error&&<div role="alert" className="bd-error">{error} Les chiffres affichés proviennent de la dernière actualisation réussie.</div>}
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicateurs du tableau de bord"><KpiCard label="Mon réseau" value={num(s.mine.length)} sub={`${ownGovs} gouvernorat${ownGovs>1?'s':''}`} icon={Building2} tone="success"/><KpiCard label="Autres enseignes" value={num(s.rivals.length)} sub={`${s.brands.filter(b=>b.slug!==current.brand).length} enseignes présentes dans la sélection`} icon={MapPin}/><KpiCard label="Présence dans le référentiel" value={s.presencePct===null?'—':pct(s.presencePct)} sub="Part du nombre de stations, sans estimation des ventes" icon={PieChart} tone="info"/><KpiCard label="Observations à vérifier" value={current.watchAvailable?num(s.pending):'—'} sub={current.watchAvailable?`${days} derniers jours · périmètre sélectionné`:'Accès soumis à votre Matrice'} icon={BellRing} tone="warning"/></div>
  <div className="bd-section-heading"><div><h2>Lire le réseau</h2><p>Cliquez sur un gouvernorat pour y limiter la page.</p></div>{current.permissions.competition&&<Button size="sm" variant="ghost" onClick={()=>setTab('competition')}>Approfondir la concurrence<ArrowRight className="h-3.5 w-3.5"/></Button>}</div>
  {!s.stations.length?<Card><CardContent className="bd-empty">Aucune station dans votre périmètre actuel.</CardContent></Card>:<div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2" aria-label="Lecture du réseau">
   <Card className="min-w-0">{chartHeader('Présence par gouvernorat',`Part de ${brandName} dans les stations recensées, du plus faible au plus fort${national.presencePct===null?'':` · trait : votre moyenne, ${pct(national.presencePct)}`}`)}<CardContent><TerritoryPresence rows={national.governorates} average={national.presencePct} selected={governorate} onSelect={setGovernorate}/></CardContent></Card>
   <div className="grid min-w-0 gap-4">
    <Card className="min-w-0">{chartHeader('Présence des enseignes','Répartition des stations sélectionnées · votre enseigne mise en évidence')}<CardContent><PresenceChart data={s} brand={current.brand}/></CardContent></Card>
    {trous&&<Card className="min-w-0">{chartHeader('Trous du réseau',`Délégations où des concurrents sont présents sans ${brandName}, les plus disputées d’abord`)}<CardContent><NetworkGaps analysis={trous} brandName={brandName} onOpen={openGaps}/></CardContent></Card>}
   </div>
  </div>}
  <div className="bd-section-heading"><div><h2>Le terrain et les signaux</h2><p>Localiser le réseau, puis examiner les observations.</p></div></div>
  <div className="grid grid-cols-1 gap-4 xl:grid-cols-3" data-dashboard-bottom>
   <Card className="min-w-0 overflow-hidden xl:col-span-2">{chartHeader('Empreinte territoriale',`${num(s.located.length)} stations sur la carte${s.located.length<s.stations.length?` sur ${num(s.stations.length)}`:''}${approchees?` · dont ${num(approchees)} à position approximative, encore à relever`:''}`)}<CardContent className="p-0"><div className="bd-map">{s.located.length?<NetworkMap stations={s.located} ownBrandSlug={current.brand} fitTo={s.located} stationLogos layers={{stations:true,roads:false,traffic:false,projects:false}} onViewDetail={current.permissions.stations?station=>{setFocusStation(station.code);setTab('map')}:undefined}/>:<div className="bd-empty">Aucune station localisable dans cette sélection.</div>}</div></CardContent></Card>
   {signals}
  </div>
  <div className="bd-notice"><Info className="h-4 w-4 shrink-0"/><span>Photographie du référentiel accessible : des nombres de stations, jamais des parts de vente.</span></div>
  <p className="bd-snapshot-footer"><ShieldCheck className="mr-1 inline h-3 w-3"/>Actualisé le {stamp(current.generatedAt)} · données et personnalisations de votre enseigne · respect du périmètre Matrice. La période sélectionnée s’applique uniquement à la veille, les stations représentent l’état actuel.</p>
 </div>
}
