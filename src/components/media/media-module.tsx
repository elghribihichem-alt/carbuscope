'use client'
import '@/styles/black-baril-media-analysis.css'
import {useCallback,useEffect,useMemo,useState} from 'react'
import dynamic from 'next/dynamic'
import {BarChart3,FileText,FlaskConical,Layers,Loader2,Maximize2,Minimize2,RotateCcw,Signpost} from 'lucide-react'
import {useAppStore} from '@/store/app-store'
import {allows} from '@/lib/tenant/matrix-policy'
import {ModuleTabs} from '@/components/shell/module-tabs'
import {Button} from '@/components/ui/button'
import {useNetworkFullscreen} from '@/components/stations/network-fullscreen'
import {UrbanParkWorkspace} from './urban-park-workspace'
import {UrbanAnalyses} from './urban-analyses'
import {UrbanTariffs} from './urban-tariffs'
import {UrbanScenarios} from './urban-scenarios'
import {URBAN_DEMO} from '@/lib/media/urban-demo'
import {freshUrbanFilters,type UrbanSupport,type UrbanFilters} from '@/lib/media/urban-park'
import {codeGouvernorat} from '@/lib/territoire/gouvernorats'
import {selectUrbanSupports,urbanProximityReady,type UrbanContext} from '@/lib/media/urban-analysis'
const LegacySimulations=dynamic(()=>import('./media-simulations').then(m=>m.MediaSimulations))
const LegacyMembers=dynamic(()=>import('./media-members').then(m=>m.MediaMembers))
const LegacyPreferences=dynamic(()=>import('./media-preferences').then(m=>m.MediaPreferences))
const TABS=[{id:'parc',label:'Parc & carte',icon:Signpost},{id:'scenarios',label:'Scénarios',icon:Layers},{id:'tarifs',label:'Tarifs',icon:FileText},{id:'analyses',label:'Analyses',icon:BarChart3},{id:'rapports',label:'Rapports',icon:FileText}]
const pending:UrbanContext={state:'LOADING',message:'Chargement du référentiel autorisé des stations…'}
export function MediaModule({brandSlug}:{brandSlug:string}){
 const session=useAppStore(s=>s.session)
 return <UrbanMediaModule key={[session?.tenantId??brandSlug,session?.id,session?.role,session?.matrix?.revision].join(':')} brandSlug={brandSlug}/>
}
function UrbanMediaModule({brandSlug}:{brandSlug:string}){
 const [districts,setDistricts]=useState<{name:string;gouvernorats:string[];codes?:string[]}[]>([])
 const session=useAppStore(s=>s.session),setNav=useAppStore(s=>s.setNav),raw=useAppStore(s=>s.nav.media)??'parc',tab=TABS.some(t=>t.id===raw)?raw:raw==='dashboard'?'analyses':'parc'
 const [mode,setMode]=useState<'reference'|'demo'>('reference'),[supports,setSupports]=useState<UrbanSupport[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[selection,setSelection]=useState<string[]>([])
 const [context,setContext]=useState<UrbanContext>(pending),[filters,setFilters]=useState<UrbanFilters>(freshUrbanFilters),[parkView,setParkView]=useState<'table'|'map'>('table'),[focus,setFocus]=useState({id:null as string|null,nonce:0})
 const {fullScreen,toggle}=useNetworkFullscreen(),onSelection=useCallback((ids:string[])=>setSelection(ids),[])
 useEffect(()=>{
  const ctrl=new AbortController()
  fetch('/api/media/park',{signal:ctrl.signal,cache:'no-store'}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error??'Chargement refusé.');return body}).then(d=>{if(!ctrl.signal.aborted){setSupports(d.supports);setDistricts(d.districts??[]);setError('');setLoading(false)}}).catch(e=>{if(!ctrl.signal.aborted){setError(e.message);setLoading(false)}})
  fetch('/api/media/park/context',{signal:ctrl.signal,cache:'no-store'}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error??'Contexte des stations indisponible.');return body}).then(d=>{if(!ctrl.signal.aborted)setContext(d)}).catch(e=>{if(!ctrl.signal.aborted)setContext({state:'ERROR',message:e.message??'Contexte des stations indisponible.'})})
  return()=>ctrl.abort()
 },[reload])
 const rows=useMemo(()=>mode==='demo'?URBAN_DEMO.map(p=>({...p,district:districts.find(d=>(d.codes??d.gouvernorats.map(codeGouvernorat)).includes(p.governorateCode??null))?.name??null})):supports,[mode,supports,districts])
 const activeContext=useMemo<UrbanContext>(()=>mode==='demo'?{state:'DEMO',message:'La proximité des stations est réservée aux positions recensées du référentiel. Les positions de démonstration restent illustratives.'}:context,[mode,context])
 const filtered=useMemo(()=>selectUrbanSupports(rows,filters,activeContext),[rows,filters,activeContext]),blocked=Boolean(filters.onlyNearby&&!urbanProximityReady(activeContext,filters))
 const canExport=session?.role==='SUPER_ADMIN'||allows(session?.matrix,'media','export'),storageKey=['bb-urban-selection:v1',session?.tenantId??brandSlug,session?.id,mode].join(':')
 const goPark=()=>setNav('media','parc'),changeFilters=(patch:Partial<UrbanFilters>)=>setFilters(current=>({...current,...patch}))
 function inspect(id:string){setFocus(current=>({id,nonce:current.nonce+1}));setParkView('map');goPark()}
 function refresh(){setLoading(true);setContext(pending);setReload(n=>n+1)}
 const deliveries=[...new Set(supports.flatMap(p=>p.source.receivedOn?[p.source.receivedOn]:[]))].sort(),latest=deliveries.at(-1)
 if(['membres','preferences','simulations'].includes(raw))return <div className="bb-urban-module"><Button variant="outline" onClick={goPark}>Revenir au parc d’affichage</Button><p className="bb-urban-notice">Espace historique conservé. Ses hypothèses de simulation restent à revoir avant utilisation avec les relevés terrain.</p>{raw==='membres'?<LegacyMembers brandSlug={brandSlug}/>:raw==='preferences'?<LegacyPreferences/>:<LegacySimulations brandSlug={brandSlug}/>}</div>
 return <div className="bb-urban-module"><header className="bb-urban-header"><div><p className="bb-urban-eyebrow">INTELLIGENCE TERRITORIALE <span>·</span> MÉDIA</p><h1>Affichage urbain <span>·</span><small>Le terrain, face par face.</small></h1></div><div><label className="bb-urban-mode"><FlaskConical aria-hidden/><select aria-label="Jeu de données du parc" value={mode} onChange={e=>{setMode(e.target.value as 'reference'|'demo');setFilters(freshUrbanFilters());setSelection([]);setFocus({id:null,nonce:0})}}><option value="reference">Référentiel partagé</option><option value="demo">Démonstration fictive</option></select></label><Button size="sm" variant="outline" disabled={loading} onClick={refresh}><RotateCcw/>Actualiser</Button><Button size="sm" variant="outline" onClick={()=>void toggle()}>{fullScreen?<Minimize2/>:<Maximize2/>}{fullScreen?'Quitter':'Plein écran'}</Button></div></header>
  <ModuleTabs value={tab} onChange={id=>setNav('media',id)} items={TABS} label="Affichage urbain"><div className="bb-urban-notice" data-demo={mode==='demo'}><span>{mode==='demo'?<FlaskConical/>:<Signpost/>}</span><p><strong>{mode==='demo'?'Mode démonstration · données fictives':!supports.some(p=>p.source.kind==='FIELD')?'Référentiel historique · données à qualifier':supports.every(p=>p.source.kind==='FIELD')?'Référentiel · relevés transmis':'Référentiel · relevés transmis et historique'}</strong>{mode==='demo'?'Supports, régies, faces et positions illustratifs.':supports.some(p=>p.source.kind==='FIELD')?<>{supports.filter(p=>p.source.kind==='FIELD').length} supports recensés. {latest?'Dernière livraison : '+latest.split('-').reverse().join('/')+'. ':''}Les dates de relevé et les sources restent propres à chaque fiche ; les passages de la régie restent déclaratifs.</>:'Les entrées historiques n’ont pas de provenance datée et restent identifiées à qualifier.'}</p></div>
  {loading&&mode==='reference'?<div className="bb-urban-empty" role="status"><Loader2 className="animate-spin"/>Chargement du parc autorisé…</div>:error&&mode==='reference'?<div className="bb-urban-empty" role="alert"><strong>Le parc n’a pas pu être chargé</strong><p>{error}</p><Button variant="outline" onClick={refresh}><RotateCcw/>Réessayer</Button></div>:<>
   <div hidden={tab!=='parc'}><UrbanParkWorkspace key={mode} supports={rows} filteredSupports={filtered} filters={filters} onFiltersChange={changeFilters} context={activeContext} blocked={blocked} view={parkView} onViewChange={setParkView} focus={focus.id} focusNonce={focus.nonce} onLocateSupport={inspect} mode={mode} storageKey={storageKey} canExport={canExport} fullScreen={fullScreen} onSelection={onSelection} onReview={()=>setNav('media','scenarios')}/></div>
   <div hidden={tab!=='scenarios'}><UrbanScenarios key={mode} dataset={mode} supports={rows} selection={selection} canCreate={session?.role!=='SUPER_ADMIN'&&allows(session?.matrix,'media','create')} canEdit={session?.role!=='SUPER_ADMIN'&&allows(session?.matrix,'media','update')} onPark={goPark}/></div>
   <div hidden={tab!=='tarifs'}><UrbanTariffs supports={rows} canEdit={session?.role!=='SUPER_ADMIN'&&allows(session?.matrix,'media','update')}/></div>
   {tab==='analyses'&&<UrbanAnalyses supports={rows} rows={filtered} filters={filters} onChange={changeFilters} context={activeContext} onInspect={inspect} blocked={blocked}/>}
   {tab==='rapports'&&<section className="bb-urban-stage"><div className="bb-urban-empty"><FileText/><strong>Rapports de campagne</strong><p>Pour conserver votre sélection de faces, utilisez l’export CSV du parc.</p><Button variant="outline" onClick={goPark}>Revenir à ma sélection</Button></div></section>}
  </>}
  </ModuleTabs>
 </div>
}
