'use client'
import {useEffect,useRef,useState} from 'react'
import {Activity,Calculator,ChartNoAxesCombined,Columns3,FolderOpen,Maximize,Minimize,RefreshCw,Plus} from 'lucide-react'
import {toast} from 'sonner'
import {Button} from '@/components/ui/button'
import {ModuleTabs} from '@/components/shell/module-tabs'
import {NetworkFullscreenContext,useNetworkFullscreen} from '@/components/stations/network-fullscreen'
import {useAppStore} from '@/store/app-store'
import {scenarioInputSchema,type ScenarioInput,type CalculationReference} from '@/lib/calculations/contract'
import {emptyCalculationInput,METHOD_CATALOG,type ActiveTool} from '@/lib/calculations/method-catalog'
import {ScenarioEditor} from './scenario-editor'
import {ScenarioLibrary} from './scenario-library'
import {ScenarioComparison,ScenarioSensitivity} from './scenario-analyses'
import {requestJson,postJson,type WorkspaceData,type ScenarioDetail,type MutationResult} from './workspace-types'
import './workspace.css'

const tabs=[{id:'activity',label:'Trafic & activité',icon:Activity},{id:'economy',label:'Économie de projet',icon:Calculator},{id:'objectives',label:'Objectifs & sensibilité',icon:ChartNoAxesCombined},{id:'compare',label:'Comparer les scénarios',icon:Columns3},{id:'library',label:'Mes scénarios',icon:FolderOpen}]
const toolTab:Record<ActiveTool,string>={TRAFFIC:'activity',STATION_ECONOMY:'economy',TARGET:'objectives'}
const tabTool:Record<string,ActiveTool>={activity:'TRAFFIC',economy:'STATION_ECONOMY',objectives:'TARGET'}
const legacyTabs:Record<string,string>={trafic:'activity',parc:'activity',couverture:'activity',veille:'activity',rentabilite:'economy','multi-sites':'compare'}
const signature=(input:ScenarioInput)=>JSON.stringify(scenarioInputSchema.safeParse(input).success?scenarioInputSchema.parse(input):input)
const message=(error:unknown)=>error instanceof Error?error.message:'Action impossible. Réessayez.'

export function CalculatorsTab(){
 const session=useAppStore(s=>s.session)
 return <CalculationWorkspace key={[session?.id,session?.tenantId,session?.matrix?.revision].join(':')}/>
}
function CalculationWorkspace(){
 const session=useAppStore(s=>s.session),setNav=useAppStore(s=>s.setNav),raw=useAppStore(s=>s.nav.calculators),tab=tabs.some(t=>t.id===raw)?raw!:legacyTabs[raw??'']??'activity',fullscreen=useNetworkFullscreen()
 const [data,setData]=useState<WorkspaceData|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[input,setInput]=useState<ScenarioInput|null>(null),[detail,setDetail]=useState<ScenarioDetail|null>(null),[references,setReferences]=useState<CalculationReference[]>([]),[ids,setIds]=useState<string[]>([])
 const createId=useRef<string|null>(null),actionId=useRef<{key:string;id:string}|null>(null),generation=useRef(0),pending=useRef(false)
 const dirty=Boolean(input&&detail&&signature(input)!==signature(detail.doc.input))
 function selectTab(id:string){setNav('calculators',id)}
 async function refresh(){const next=await requestJson<WorkspaceData>('/api/calculations/workspace');setData(next);if(!input){setInput(emptyCalculationInput('TRAFFIC',next.today));createId.current=crypto.randomUUID()}return next}
 useEffect(()=>{const token=++generation.current;setData(null);setDetail(null);setInput(null);setReferences([]);setError('');createId.current=null;pending.current=false;setBusy(false);void requestJson<WorkspaceData>('/api/calculations/workspace').then(next=>{if(token!==generation.current)return;setData(next);setInput(emptyCalculationInput('TRAFFIC',next.today));createId.current=crypto.randomUUID()}).catch(e=>{if(token===generation.current)setError(message(e))});return()=>{generation.current++}},[session?.id,session?.tenantId,session?.matrix?.revision])
 function discard(){if(!input)return true;const changed=detail?dirty:Boolean(input.title.trim()||input.context.target||input.context.period||input.referenceIds.length||input.hypotheses.some(h=>h.quantity.state==='KNOWN'));return !changed||window.confirm('Quitter les modifications non enregistrées de ce scénario ?')}
 function begin(tool:ActiveTool){if(!data||busy||!data.permissions.create||!discard())return;setDetail(null);setInput(emptyCalculationInput(tool,data.today));setReferences([]);createId.current=crypto.randomUUID();actionId.current=null;setError('');selectTab(toolTab[tool])}
 async function locked(work:()=>Promise<void>){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await work()}catch(e){setError(message(e));toast.error(message(e))}finally{pending.current=false;setBusy(false)}}
 async function load(id:string){const next=await requestJson<ScenarioDetail>('/api/calculations/scenarios?id='+encodeURIComponent(id));setDetail(next);setInput(next.doc.input);setReferences(next.references);createId.current=null;actionId.current=null;return next}
 function open(id:string){if(!discard())return;void locked(async()=>{const next=await load(id);selectTab(toolTab[next.doc.input.tool as ActiveTool])})}
 async function resolve(next:ScenarioInput){await locked(async()=>{const result=await postJson<{references:CalculationReference[]}>('/api/calculations/references',{input:next});setInput(next);setReferences(result.references)})}
 function save(calculate:boolean){if(!input||!data)return;const snapshot=input;void locked(async()=>{
  let doc=detail?.doc
  if(!doc){createId.current??=crypto.randomUUID();const result=await postJson<MutationResult>('/api/calculations/scenarios',{action:'CREATE',requestId:createId.current,input:snapshot});doc=result.doc;setDetail({doc,references,upToDate:false,referenceError:null,history:[]});setInput(doc.input)}
  else if(dirty){const result=await postJson<MutationResult>('/api/calculations/scenarios',{action:'UPDATE',id:doc.id,version:doc.version,input:snapshot});doc=result.doc;setDetail({...detail!,doc,upToDate:false});setInput(doc.input)}
  if(calculate){const result=await postJson<MutationResult>('/api/calculations/scenarios',{action:'CALCULATE',id:doc.id,version:doc.version});doc=result.doc}
  await load(doc.id);await refresh();toast.success(calculate?'Calcul serveur enregistré.':'Brouillon enregistré.')
 })}
 function action(action:'FINALIZE'|'ARCHIVE'|'RESTORE'|'REVISE'|'DUPLICATE'){if(!detail)return;void locked(async()=>{const key=detail.doc.id+':'+detail.doc.version+':'+action;if(actionId.current?.key!==key)actionId.current={key,id:crypto.randomUUID()};const result=await postJson<MutationResult>('/api/calculations/scenarios',{action,id:detail.doc.id,version:detail.doc.version,...(['REVISE','DUPLICATE'].includes(action)?{requestId:actionId.current.id}:{})});const next=await load(result.doc.id);await refresh();selectTab(toolTab[next.doc.input.tool as ActiveTool]);toast.success('Scénario mis à jour.')})}
 function exportScenario(){if(!detail)return;void locked(async()=>{const body=await requestJson('/api/calculations/scenarios/export?id='+encodeURIComponent(detail.doc.id)),url=URL.createObjectURL(new Blob([JSON.stringify(body,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='BLACK-BARIL-scenario-'+detail.doc.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})}
 function economy(){if(!data||!detail||!discard())return;const source=detail.doc,next=emptyCalculationInput('STATION_ECONOMY',data.today);next.title=(source.input.title+' · économie').slice(0,180);next.context={...source.input.context,timeBasis:METHOD_CATALOG.STATION_ECONOMY.timeBasis};next.referenceIds=['scenario:'+source.id+':litresDay'];next.hypotheses=next.hypotheses.filter(h=>h.key!=='volumeDay');void prepare(next)}
 async function prepare(next:ScenarioInput){if(!data?.permissions.create)return;await locked(async()=>{const result=await postJson<{references:CalculationReference[]}>('/api/calculations/references',{input:next});setDetail(null);setInput(next);setReferences(result.references);createId.current=crypto.randomUUID();selectTab(toolTab[next.tool as ActiveTool])})}
 const currentTool=tabTool[tab],showEditor=input&&currentTool===input.tool
 return <NetworkFullscreenContext.Provider value={fullscreen}><section className={'bb-calculators '+(fullscreen.fullScreen?'bc-fullscreen':'')} aria-label="Calculateurs"><header className="bc-heading"><div><h1>Calculateurs <span>·</span> <small>Études & scénarios</small></h1><p>Des hypothèses explicites, des références datées et des résultats conservés par enseigne.</p></div><div className="bc-tools"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void locked(async()=>{await refresh();if(detail&&!dirty)await load(detail.doc.id)})}><RefreshCw size={15}/>Actualiser</Button><Button size="sm" variant="outline" aria-label={fullscreen.fullScreen?'Quitter le plein écran':'Afficher les calculateurs en plein écran'} onClick={()=>void fullscreen.toggle()}>{fullscreen.fullScreen?<Minimize size={15}/>:<Maximize size={15}/>}</Button></div></header>
 {error&&<div className="bc-error" role="alert">{error}</div>}
 {!data?<div className="bc-empty">{error?'Le chargement a échoué. Utilisez Actualiser pour réessayer.':'Chargement du périmètre autorisé…'}</div>:<ModuleTabs value={tab} onChange={selectTab} items={tabs} label="Parcours des calculateurs">
 {currentTool&&<>{showEditor?<ScenarioEditor key={input.tool+':'+(detail?.doc.id??'new')} data={data} input={input} detail={detail} references={references} busy={busy} dirty={dirty} onInput={setInput} onReferences={resolve} onSave={save} onAction={action} onExport={exportScenario} onEconomy={economy}/>:<div className="bc-landing"><h2>{METHOD_CATALOG[currentTool].label}</h2><p>{METHOD_CATALOG[currentTool].description}</p>{data.permissions.create&&<Button disabled={busy} onClick={()=>begin(currentTool)}><Plus size={16}/>Nouvelle étude</Button>}<Button variant="outline" onClick={()=>selectTab('library')}>Ouvrir un scénario enregistré</Button></div>}{showEditor&&data.permissions.create&&<div className="bc-tools bc-new"><Button variant="outline" size="sm" disabled={busy} onClick={()=>begin(currentTool)}><Plus size={14}/>Nouvelle étude indépendante</Button></div>}</>}
 {tab==='objectives'&&<ScenarioSensitivity data={data} detail={detail} onVariant={next=>{if(discard())void prepare(next)}}/>}
 {tab==='compare'&&<ScenarioComparison data={data} ids={ids} onIds={setIds}/>}
 {tab==='library'&&<ScenarioLibrary data={data} busy={busy} onOpen={open} onNew={begin} onCompare={selected=>{setIds(selected);selectTab('compare')}}/>}
 </ModuleTabs>}
 </section></NetworkFullscreenContext.Provider>
}
