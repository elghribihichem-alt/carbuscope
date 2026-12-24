'use client'
import {stationFieldKnown,stationTrafficLabel} from '@/lib/station-source'
import {memeSituation} from '@/lib/situation'
import {A_COMPLETER,compterManques,manque,type Manque} from '@/lib/station-completude'
import {flushSync} from 'react-dom'

import {allows} from '@/lib/tenant/matrix-policy'

// CarbuScope — Module A.4 « Mes stations » : gestion du parc propre de l'enseigne.
// États (toutes / actives / rénovation / projet / fermées), compteurs « à compléter », barre d'actions
// (recherche, gouvernorat, tri, ajouter, exports CSV/Excel/PDF), tableau responsive
// avec en-tête sticky + pagination, fiche complète et éditeur en Dialog.

import { useCallback, useEffect, useMemo, useState } from "react"
import { canManageStation } from "@/lib/station-permissions"
import { StationRegisterView } from "./station-register-view"
import { StationEtatDialog } from "./station-etat-dialog"
import { calculerProximites, type ProximiteStation } from "@/lib/proximite-stations"
import { nomsDesClasses } from "@/lib/station-classification"
import { codeGouvStation, dansDistrict, memeDelegation, memeGouvernorat, nomDelegStation, nomGouvStation } from "@/lib/territoire/station"
import {StationStatistics} from './station-statistics'
import type {StatisticsFilters} from '@/lib/station-statistics'
import dynamic from 'next/dynamic'
import {StationOverview} from './station-overview'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import { toast } from "sonner"
import { useAppStore } from "@/store/app-store"
import type { StationDTO, StationStatus } from "@/lib/types"
import { SERVICE_LABELS, STATUS_LABELS } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { ErrorState, TabSkeleton } from "@/components/shell/loading"
import { StationCompareDialog, MAX_COMPARE_STATIONS } from "./station-compare-dialog"
import { StationDetailDialog } from "./station-detail-dialog"
import { StationFormDialog } from "./station-form-dialog"
import { downloadText, formatDateFr, normalizeFr, todayStamp } from "./station-utils"

const PAGE_SIZE = 20
const MAX_COMPARE = MAX_COMPARE_STATIONS // nombre maximal de stations comparables côte à côte
const NetworkMapWorkspace = dynamic(() => import('./network-map-workspace').then(m => m.NetworkMapWorkspace), { ssr: false, loading: () => <TabSkeleton title="Chargement de la carte du réseau…" /> })

type SubTabKey = "all" | "ACTIVE" | "RENOVATION" | "PROJECT" | "CLOSED" | "UNKNOWN" | "BRAND_CHANGE"
type SortKey =
  | "name-asc" | "name-desc"
  | "gov-asc" | "gov-desc"
  | "verified-desc" | "verified-asc"
  | "code-asc" | "code-desc"
  | "status-asc" | "status-desc"
  | "rival-asc" | "rival-desc"

const SUB_TABS: { key: SubTabKey; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "UNKNOWN", label: "À établir" },
  { key: "ACTIVE", label: "Actives" },
  { key: "RENOVATION", label: "En rénovation" },
  { key: "PROJECT", label: "En projet" },
  { key: "CLOSED", label: "Fermées" },
  { key: "BRAND_CHANGE", label: "Changement d’enseigne" },
]

const SORT_SELECT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "status-asc", label: "État : à établir d’abord" },
  { value: "gov-asc", label: "Gouvernorat (A → Z)" },
  { value: "rival-asc", label: "Concurrent le plus proche" },
  { value: "rival-desc", label: "Concurrent le plus éloigné" },
  { value: "name-asc", label: "Nom (A → Z)" },
  { value: "name-desc", label: "Nom (Z → A)" },
  { value: "verified-desc", label: "Vérification (récente)" },
  { value: "verified-asc", label: "Vérification (ancienne)" },
  { value: "code-asc", label: "Code (A → Z)" },
]

// L’état à établir passe en tête : c’est la file de travail du réseau.
const STATUS_ORDER: Record<string, number> = { UNKNOWN: -1, ACTIVE: 0, RENOVATION: 1, PROJECT: 2, CLOSED: 3, BRAND_CHANGE: 4 }
const statutEffectif = (s: StationDTO) => stationFieldKnown(s, "status") ? s.status : "UNKNOWN"

const PRINT_CSS = `
@media print {
  header, footer { display: none !important; }
  #contenu > *:not(.cs-print-root):not(:has(.cs-print-root)) { display: none !important; }
  .bb-module-tablist { display: none !important; }
  .cs-print-root > .cs-screen { display: none !important; }
  .cs-print-root > .cs-print { display: block !important; }
  .cs-print-root > .cs-print-instruction { display: block !important; }
}
@page { size: A4 landscape; margin: 10mm; }
`

function sortField(key: SortKey): string {
  return key.slice(0, key.lastIndexOf("-"))
}

function toggleSort(cur: SortKey, target: SortKey): SortKey {
  if (sortField(cur) !== sortField(target)) return target
  const field = sortField(cur)
  return cur.endsWith("-asc") ? (`${field}-desc` as SortKey) : (`${field}-asc` as SortKey)
}

function compareStations(a: StationDTO, b: StationDTO, sort: SortKey, proximites?: Map<string, ProximiteStation>): number {
  const field = sortField(sort)
  const mul = sort.endsWith("-asc") ? 1 : -1
  let r = 0
  if (field === "code") r = a.code.localeCompare(b.code, "fr")
  else if (field === "name") r = a.name.localeCompare(b.name, "fr")
  else if (field === "gov") r = nomGouvStation(a).localeCompare(nomGouvStation(b), "fr") || nomDelegStation(a).localeCompare(nomDelegStation(b), "fr")
  else if (field === "verified") r = new Date(a.lastVerified).getTime() - new Date(b.lastVerified).getTime()
  else if (field === "status") r = (STATUS_ORDER[statutEffectif(a)] ?? 9) - (STATUS_ORDER[statutEffectif(b)] ?? 9) || nomGouvStation(a).localeCompare(nomGouvStation(b), "fr")
  else if (field === "rival") r = (proximites?.get(a.id)?.concurrent?.distanceKm ?? Infinity) - (proximites?.get(b.id)?.concurrent?.distanceKm ?? Infinity) || 0
  if (r === 0) return a.code.localeCompare(b.code, "fr")
  return r * mul
}

export function StationsTab() {
  const selectedBrand = useAppStore(s=>s.brandSlug)
  const session = useAppStore(s=>s.session)
  const brandSlug = session?.role === 'SUPER_ADMIN' ? selectedBrand : session?.brandSlug ?? selectedBrand
  const [scope,setScope] = useState<'own'|'all'|'competitors'>('own')
  const setTab = useAppStore((s) => s.setTab)
  const globalTab=useAppStore(s=>s.tab)
  const [statisticsVisible,setStatisticsVisible]=useState(false)
  const representation = statisticsVisible?'statistics':globalTab==='map'?'map':'table'
  const [analysisSubset,setAnalysisSubset]=useState<{ids:string[];label:string}|null>(null)
  const locateRequest = useAppStore(s => s.nav['station-locate'])
  const setNav = useAppStore(s => s.setNav)
  const focusStationCode = useAppStore(s => s.focusStationCode)
  const setFocusStation = useAppStore((s) => s.setFocusStation)

  const [data, setData] = useState<{ brand: string; stations: StationDTO[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [printSnapshot,setPrintSnapshot]=useState<{rows:StationDTO[];brandName:string;status:string;governorate:string;search:string;date:string}|null>(null)
  useEffect(()=>{const clear=()=>setPrintSnapshot(null);window.addEventListener('afterprint',clear);return()=>window.removeEventListener('afterprint',clear)},[])
  useEffect(()=>{const refresh=()=>setReloadKey(k=>k+1);window.addEventListener('black-baril-stations-changed',refresh);return()=>window.removeEventListener('black-baril-stations-changed',refresh)},[])

  const [subTab, setSubTab] = useState<SubTabKey>("all")
  const [search, setSearch] = useState("")
  const [govFilter, setGovFilter] = useState("all")
  const [districtFilter,setDistrictFilter]=useState('all')
  const [delegationFilter,setDelegationFilter]=useState('all')
  const [roadFilter,setRoadFilter]=useState('all')
  const [roadReferences,setRoadReferences]=useState<string[]>([])
  const [districts,setDistricts]=useState<{id:string;name:string;gouvernorats:string[]}[]>([])
  const [cardDetailId,setCardDetailId]=useState<string|null>(null)
  const [category, setCategory] = useState('all')
  const [service, setService] = useState('all')
  const [situation, setSituation] = useState<StatisticsFilters['situation']>('all')
  const [aCompleter, setACompleter] = useState<Manque | null>(null)
  const [sort, setSort] = useState<SortKey>("status-asc")
  const [page, setPage] = useState(0)

  const [detailId, setDetailId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formStation, setFormStation] = useState<StationDTO | null>(null)

  // ---- Comparateur de stations (2 à 3) ----
  const [selection, setSelection] = useState<StationDTO[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [etatStation, setEtatStation] = useState<StationDTO | null>(null)
  const [fichesEnCours, setFichesEnCours] = useState(false)

  // ---- Chargement du parc de l'enseigne connectée ----
  useEffect(() => {
    const ctrl = new AbortController()
    async function loadNetwork() {
      const districtResponse=await fetch('/api/tenant/districts',{signal:ctrl.signal})
      if(!districtResponse.ok)throw Error('Le découpage des districts ne peut pas être chargé.')
      const districtData=await districtResponse.json()
      if(!Array.isArray(districtData.districts))throw Error('Découpage territorial invalide.')
      const roadResponse=await fetch('/api/tenant/road-references',{signal:ctrl.signal})
      if(!roadResponse.ok)throw Error('Le référentiel routier ne peut pas être chargé.')
      const roadData=await roadResponse.json()
      if(!Array.isArray(roadData.references))throw Error('Référentiel routier invalide.')
      const network: StationDTO[] = []
      let total = Infinity
      while (network.length < total) {
        const res = await fetch(`/api/stations?limit=2200&offset=${network.length}&sort=traffic`, { signal: ctrl.signal })
        if (!res.ok) throw new Error(`Erreur ${res.status}`)
        const json = await res.json() as { stations: StationDTO[]; total: number }
        if (!Array.isArray(json.stations) || !Number.isFinite(json.total)) throw new Error("Réponse du référentiel invalide")
        total = json.total
        if (json.stations.length === 0 && network.length < total) throw new Error("Chargement incomplet du réseau. Réessayez.")
        network.push(...json.stations)
      }
      if (ctrl.signal.aborted) return
      setData({ brand: brandSlug, stations: network })
      setDistricts(districtData.districts)
      setRoadReferences(roadData.references)
      setError(null)
    }
    loadNetwork().catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return
        setError(e instanceof Error ? e.message : "Erreur inconnue")
      })
    return () => ctrl.abort()
  }, [brandSlug, reloadKey])

  // Données affichables : seulement si elles correspondent à l'enseigne courante (sinon → squelette)
  const network = data !== null && data.brand === brandSlug ? data.stations : null
  // Proximité calculée sur tout le référentiel chargé, quel que soit le périmètre affiché.
  const proximites = useMemo(() => network === null ? new Map<string, ProximiteStation>() : calculerProximites(network), [network])
  const stations = useMemo(()=>network===null?null:network.filter(station=>scope==='all'||(scope==='own'?station.brandSlug===brandSlug:station.brandSlug!==brandSlug)),[network,scope,brandSlug])
  const nomsClasses = useMemo(() => nomsDesClasses(network), [network])
  const ownBrandName = network?.find(station=>station.brandSlug===brandSlug)?.brandName ?? session?.brandName ?? brandSlug
  const brandName = scope==='own'?ownBrandName:scope==='all'?'Toutes les enseignes':'Réseaux concurrents'
  const scopes = [
    {key:'own',label:'Mon enseigne',count:network?.filter(station=>station.brandSlug===brandSlug).length??0},
    {key:'all',label:'Toutes les enseignes',count:network?.length??0},
    {key:'competitors',label:'Concurrents uniquement',count:network?.filter(station=>station.brandSlug!==brandSlug).length??0},
  ]

  // ---- Sélecteurs d'action ----
  const openCreate = useCallback(() => {
    if (!canManageStation(session,brandSlug,'create')) return
    setFormStation(null)
    setFormOpen(true)
  }, [session,brandSlug])

  const openEdit = useCallback((s: StationDTO) => {
    if (!canManageStation(session,s.brandSlug)) return
    setFormStation(s)
    setFormOpen(true)
  }, [session])

  const handleSaved = useCallback((station: StationDTO, created: boolean) => {
    // Fusion immédiate dans la liste affichée, puis resynchronisation en arrière-plan.
    setData((prev) => {
      if (prev === null || prev.brand !== brandSlug) return prev
      const next = created
        ? [station, ...prev.stations]
        : prev.stations.map((s) => (s.id === station.id ? station : s))
      return { ...prev, stations: next }
    })
    setReloadKey((k) => k + 1)
  }, [brandSlug])

  // ---- Valeurs dérivées ----
  const govOptions = useMemo(() => {
    if (stations === null) return []
    const district=districts.find(d=>d.id===districtFilter)
    if(districtFilter!=='all'&&!district)return []
    // Référentiel territorial (R4c) : une option par CODE, libellée au nom de l'enseigne (« Béja » et « Beja » ne font plus deux lignes).
    const parCode=new Map<string,string>()
    for(const s of stations)if(!district||dansDistrict(s,district)){const c=codeGouvStation(s);if(c&&!parCode.has(c))parCode.set(c,nomGouvStation(s))}
    return [...parCode].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,"fr"))
  }, [stations,districts,districtFilter])

  const counts = useMemo(() => {
    const base: Record<SubTabKey, number> = { all: 0, ACTIVE: 0, RENOVATION: 0, PROJECT: 0, CLOSED: 0, UNKNOWN:0, BRAND_CHANGE: 0 }
    let closed = 0
    for (const s of stations ?? []) {
      base.all += 1
      const statut = statutEffectif(s)
      if (statut === "ACTIVE") base.ACTIVE += 1
      else if(statut === "UNKNOWN") base.UNKNOWN += 1
      else if (statut === "RENOVATION") base.RENOVATION += 1
      else if (statut === "PROJECT") base.PROJECT += 1
      else if(statut === "CLOSED") closed += 1
      else if(statut === "BRAND_CHANGE") base.BRAND_CHANGE += 1
    }
    return { ...base, CLOSED: closed }
  }, [stations])

  const effectiveGov = govFilter === "all" || govOptions.some(o => o.value === govFilter) ? govFilter : "all"
  const delegationOptions=useMemo(()=>{
    const gouvs=new Set(govOptions.map(o=>o.value)),parCode=new Map<string,string>()
    for(const s of stations??[]){const g=codeGouvStation(s);if(s.delegationCode&&g&&gouvs.has(g)&&(effectiveGov==='all'||g===effectiveGov)&&!parCode.has(s.delegationCode))parCode.set(s.delegationCode,effectiveGov==='all'?`${nomDelegStation(s)} · ${nomGouvStation(s)}`:nomDelegStation(s))}
    return [...parCode].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,'fr'))
  },[stations,govOptions,effectiveGov])
  const q = normalizeFr(search.trim())
  const govLabel = govOptions.find(o => o.value === effectiveGov)?.label ?? effectiveGov

  const baseFiltered = useMemo(() => {
    if (stations === null) return []
    let list = stations
    const district=districts.find(d=>d.id===districtFilter)
    if(district)list=list.filter(s=>dansDistrict(s,district))
    if(delegationFilter!=='all')list=list.filter(s=>memeDelegation(s,delegationFilter))
    if(roadFilter!=='all')list=list.filter(s=>roadFilter==='unassigned'?!s.roadLinks?.length:s.roadLinks?.some(link=>link.code===roadFilter))
    if (subTab !== "all") list = list.filter((s) => statutEffectif(s) === (subTab as StationStatus))
    if (effectiveGov !== "all") list = list.filter((s) => memeGouvernorat(s, effectiveGov))
    if (category !== 'all') list = list.filter(s => category === 'unrated' ? !s.classification : s.classification?.category === category)
    if (situation !== 'all') list = list.filter(s => memeSituation(s, situation))
    if (service !== 'all') list = list.filter(s => s.services.includes(service))
    if (q !== "") list = list.filter((s) => normalizeFr(`${s.name} ${s.brandName} ${s.code} ${nomGouvStation(s)} ${nomDelegStation(s)} ${s.gouvernorat} ${s.delegation} ${s.address}`).includes(q))
    return [...list].sort((a, b) => compareStations(a, b, sort, proximites))
  }, [stations, subTab, effectiveGov, q, sort, category, service,situation,districts,districtFilter,delegationFilter,roadFilter,proximites])
  const perimetreFiltre=useMemo(()=>{if(!analysisSubset||representation==='statistics')return baseFiltered;const ids=new Set(analysisSubset.ids);return baseFiltered.filter(s=>ids.has(s.id))},[baseFiltered,analysisSubset,representation])
  // Compteurs « à compléter » : comptés sur les filtres en cours, donc un clic affiche exactement ce nombre de fiches.
  // Les Statistiques les ignorent : leur PDF est recalculé par le serveur à partir des seuls filtres communs.
  const manques=useMemo(()=>compterManques(perimetreFiltre),[perimetreFiltre])
  const filtered=useMemo(()=>aCompleter&&representation!=='statistics'?perimetreFiltre.filter(s=>manque(s,aCompleter)):perimetreFiltre,[perimetreFiltre,aCompleter,representation])
  const statisticsFilters:StatisticsFilters={scope,status:subTab,search,district:districtFilter,governorate:effectiveGov,delegation:delegationFilter,category:category as StatisticsFilters['category'],service,road:roadFilter,situation}
  const applyStatisticsFilters=(f:StatisticsFilters)=>{setAnalysisSubset(null);setScope(f.scope);setSubTab(f.status);setSearch(f.search);setDistrictFilter(f.district);setGovFilter(f.governorate);setDelegationFilter(f.delegation);setCategory(f.category);setService(f.service);setRoadFilter(f.road);setSituation(f.situation??'all');setPage(0)}

  const locate = useCallback((code: string) => {
    // A nearby station or a retained selection may be outside today's filters.
    // An explicit "locate" must still reveal it, while ordinary view switching preserves filters.
    if (!filtered.some(station=>station.code===code)) {
      setScope('all');setSubTab('all');setSearch('');setGovFilter('all');setCategory('all');setService('all');setSituation('all');setACompleter(null);setPage(0)
      setDistrictFilter('all');setDelegationFilter('all');setRoadFilter('all')
    }
    setFocusStation(code)
    setTab('map')
  }, [filtered,setFocusStation,setTab])

  // An explicit global search must reveal the chosen station, including a rival
  // hidden by the register's current filters. Permissions remain server-scoped.
  useEffect(() => {
    if (!network || !locateRequest) return
    const timer = setTimeout(() => {
      if (network.some(station => station.code === locateRequest)) locate(locateRequest)
      setNav('station-locate', '')
    }, 0)
    return () => clearTimeout(timer)
  }, [network, locateRequest, locate, setNav])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const paged = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)


  const canExport=session?.role==='SUPER_ADMIN'||allows(session?.matrix,'stations','export')
  const requestExport=useCallback(async(rows:StationDTO[])=>{
    const response=await fetch('/api/stations/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:rows.map(row=>row.id)})})
    const result=await response.json()
    if(!response.ok)throw new Error(result.error??'Export refusé.')
    return result as {csv:string;count:number}
  },[])
  const exportRows=useCallback(async(rows:StationDTO[],extension:'csv'|'xlsx')=>{
    try{
      if(extension==='csv'){const result=await requestExport(rows);downloadText(result.csv,`black-baril-stations-${brandSlug}-${todayStamp()}.csv`,'text/csv');toast.success(`${result.count} stations exportées`);return}
      const contexte=[brandName,`état : ${SUB_TABS.find(t=>t.key===subTab)?.label??'Toutes'}`,effectiveGov&&effectiveGov!=='all'?`gouvernorat : ${govLabel}`:'',search.trim()?`recherche « ${search.trim()} »`:'',aCompleter?`à compléter : ${A_COMPLETER[aCompleter].libelle.toLowerCase()}`:'',rows.length!==filtered.length?`sélection de ${rows.length} station(s)`:''].filter(Boolean).join(' · ')
      const response=await fetch('/api/stations/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:rows.map(row=>row.id),format:'xlsx',contexte})})
      if(!response.ok){const body=await response.json();throw Error(body.error??'Export refusé.')}
      const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=url;link.download=`black-baril-stations-${brandSlug}-${todayStamp()}.xlsx`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),2000);toast.success(`${response.headers.get('X-Export-Count')??rows.length} stations exportées`)
    }catch(error){toast.error(error instanceof Error?error.message:'Export impossible.')}
  },[requestExport,brandSlug,brandName,subTab,effectiveGov,govLabel,search,aCompleter,filtered])
  const doExportCsv=useCallback(()=>{void exportRows(filtered,'csv')},[exportRows,filtered])
  const doExportExcel=useCallback(()=>{void exportRows(filtered,'xlsx')},[exportRows,filtered])
  const doExportPdf=useCallback(()=>{void requestExport(filtered).then(()=>{
    flushSync(()=>setPrintSnapshot({rows:[...filtered],brandName,status:SUB_TABS.find(t=>t.key===subTab)?.label??'Toutes',governorate:effectiveGov,search:search.trim(),date:new Date().toISOString()}))
    window.print()
  }).catch(error=>{setPrintSnapshot(null);toast.error(error instanceof Error?error.message:'Impression refusée.')})},[requestExport,filtered,brandName,subTab,effectiveGov,search])
  useEffect(()=>{
    const printShortcut=(event:KeyboardEvent)=>{
      if(representation==='statistics'||compareOpen)return
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='p'){
        event.preventDefault();if(event.repeat)return
        if(canExport&&filtered.length)doExportPdf()
        else toast.error(canExport?'Aucune station à imprimer.':'Votre profil ne permet pas cet export.')
      }
    }
    window.addEventListener('keydown',printShortcut)
    return()=>window.removeEventListener('keydown',printShortcut)
  },[canExport,filtered.length,doExportPdf,representation,compareOpen])

  const resetFilters = useCallback(() => {
    setAnalysisSubset(null)
    setSubTab("all")
    setSearch("")
    setGovFilter("all")
    setDistrictFilter('all');setDelegationFilter('all');setRoadFilter('all')
    setCategory('all')
    setService('all')
    setSituation('all')
    setACompleter(null)
    setPage(0)
  }, [])

  // Sélection multiple pour export ; le comparateur conserve sa limite de trois.
  const toggleCompare = useCallback((station: StationDTO) => {
    setSelection(previous => previous.some(s => s.id === station.id)
      ? previous.filter(s => s.id !== station.id)
      : [...previous, station])
  }, [])

  const compareSelection = useMemo(() => selection.map(selected =>
    stations?.find(s => s.id === selected.id) ?? selected), [selection, stations])
  const compareIds = compareSelection.map(s => s.id)

  const onSortClick = useCallback((target: SortKey) => {
    setPage(0)
    setSort((cur) => toggleSort(cur, target))
  }, [])

  // ---- États de chargement ----
  if (stations === null && error === null) {
    return <TabSkeleton title="Chargement des stations…" />
  }
  if (stations === null && error !== null) {
    return <ErrorState message={`Impossible de charger le parc ${brandSlug} : ${error}`} retry={() => setReloadKey((k) => k + 1)} />
  }

  return (
    <div className="cs-print-root">
      <style>{PRINT_CSS}</style>

      {error && <div role="alert" className="mx-6 mt-5 rounded border border-red-300 p-3 text-sm">Actualisation impossible : {error}. <Button variant="link" onClick={() => setReloadKey(k => k + 1)}>Réessayer</Button></div>}
      {analysisSubset&&representation!=='statistics'&&<div className="bb-analysis-subset" role="status"><span>Périmètre analytique : {analysisSubset.label} · {filtered.length} stations dans les filtres actuels</span><Button variant="ghost" size="sm" onClick={()=>setAnalysisSubset(null)}>Effacer ce périmètre</Button></div>}
      <StationRegisterView
        proximites={proximites}
        onEtat={setEtatStation}
        statisticsContent={filterSlots=><StationStatistics filterSlots={filterSlots} ownBrandSlug={brandSlug} enabled={representation==='statistics'} rows={baseFiltered} districts={districts} filters={statisticsFilters} onApplyFilters={applyStatisticsFilters} onInspect={(ids,target,label)=>{setAnalysisSubset({ids,label});setPage(0);setStatisticsVisible(false);setTab(target==='map'?'map':'stations')}}/>}
        roadReferences={roadReferences}
        districts={districts} district={districtFilter} onDistrict={v=>{setDistrictFilter(v);setGovFilter('all');setDelegationFilter('all');setPage(0)}}
        delegations={delegationOptions} delegation={delegationFilter} onDelegation={v=>{setDelegationFilter(v);setPage(0)}}
        road={roadFilter} onRoad={v=>{setRoadFilter(v);setPage(0)}}
        onCardDetail={setCardDetailId}
        renderOverview={station=><StationOverview key={station.id+':'+station.editVersion} station={station} canEdit={canManageStation(session,station.brandSlug)} onEdit={openEdit} onSaved={handleSaved} onLocate={locate} onDrawer={setDetailId}/>}
        representation={representation} onRepresentation={value=>{setStatisticsVisible(value==='statistics');if(value!=='statistics')setTab(value==='map'?'map':'stations')}}
        nomsClasses={nomsClasses} category={category} onCategory={value=>{setCategory(value);setPage(0)}}
        situation={situation} onSituation={value=>{setSituation(value as StatisticsFilters['situation']);setPage(0)}}
        service={service} onService={value=>{setService(value);setPage(0)}}
        mapContent={representation === 'map' ? <NetworkMapWorkspace
          stations={filtered} ownBrandSlug={brandSlug} focusCode={focusStationCode}
          selected={compareSelection} onToggleSelection={toggleCompare}
          onSelectMany={rows=>setSelection(previous=>[...previous,...rows.filter(row=>!previous.some(s=>s.id===row.id))])}
          onDetail={setDetailId}
        /> : null}
        brandName={brandName} positions={{confirmees:(stations??[]).filter(s=>s.territoryCheck==='CONFIRMEE_TERRAIN').length,total:stations?.length??0}}
        manques={manques} aCompleter={aCompleter} onACompleter={v=>{setACompleter(v);setPage(0)}}
        scopes={scopes} scope={scope} onScope={value=>{setScope(value as typeof scope);setPage(0);setSelection([])}}
        canExport={canExport} canCreate={scope==='own' && canManageStation(session,brandSlug,'create')} canEdit={station=>canManageStation(session,station.brandSlug)}
        tabs={SUB_TABS.map(t => ({ ...t, count: counts[t.key] }))}
        activeTab={subTab} onTab={v => { setSubTab(v as SubTabKey); setPage(0) }}
        search={search} onSearch={v => { setSearch(v); setPage(0) }}
        governorates={govOptions} governorate={effectiveGov}
        onGovernorate={v => { setGovFilter(v);setDelegationFilter('all'); setPage(0) }}
        sort={sort} sortOptions={SORT_SELECT_OPTIONS}
        onSort={v => { setSort(v as SortKey); setPage(0) }}
        onColumnSort={v => onSortClick(v as SortKey)}
        rows={paged} filteredCount={filtered.length}
        selected={compareSelection} onSelect={toggleCompare}
        onSelectPage={checked => setSelection(previous => checked
          ? [...previous, ...paged.filter(s => !previous.some(item => item.id === s.id))]
          : previous.filter(s => !paged.some(item => item.id === s.id)))}
        onClearSelection={() => setSelection([])}
        onExportSelection={()=>{void exportRows(compareSelection,'xlsx')}}
        onCompare={() => setCompareOpen(true)} maxCompare={MAX_COMPARE}
        fichesEnCours={fichesEnCours}
        onFichesPdf={() => {
          if (fichesEnCours || !network || !compareSelection.length) return
          if (compareSelection.length > 60) { toast.error('Fiches limitées à 60 stations par fichier : affinez la sélection.'); return }
          setFichesEnCours(true)
          void import('@/lib/fiche-station-pdf').then(({ telechargerFichesStations }) => telechargerFichesStations({ stations: compareSelection, reseau: network, auteur: session?.name ?? 'Utilisateur', espace: { slug: session?.brandSlug ?? brandSlug, nom: ownBrandName } }))
            .then(r => toast.success(`${compareSelection.length > 1 ? 'Fiches prêtes' : 'Fiche prête'} · ${r.sizeKb} Ko`))
            .catch(e => toast.error(e instanceof Error ? e.message : 'Fiches indisponibles.'))
            .finally(() => setFichesEnCours(false))
        }}
        onDetail={setDetailId} onEdit={openEdit} onLocate={locate} onCreate={openCreate}
        onCsv={doExportCsv} onExcel={doExportExcel} onPdf={doExportPdf} onReset={resetFilters}
        onRapport={() => {
          if (!network || !filtered.length) { toast.error('Aucune station dans la vue filtrée.'); return }
          const perimetre = [brandName, `état : ${SUB_TABS.find(t => t.key === subTab)?.label ?? 'Toutes'}`, effectiveGov !== 'all' ? `gouvernorat : ${govLabel}` : 'Tunisie entière', search.trim() ? `recherche « ${search.trim()} »` : '', aCompleter ? `à compléter : ${A_COMPLETER[aCompleter].libelle.toLowerCase()}` : ''].filter(Boolean).join(' · ')
          toast.promise(import('@/lib/rapport-reseau-pdf').then(({ telechargerRapportReseau }) => telechargerRapportReseau({ stations: filtered, reseau: network, ancre: { slug: session?.brandSlug ?? brandSlug, nom: ownBrandName }, perimetre, auteur: session?.name ?? 'Utilisateur' })),
            { loading: 'Rapport de réseau en cours…', success: r => `Rapport prêt · ${r.sizeKb} Ko`, error: e => e instanceof Error ? e.message : 'Rapport indisponible.' })
        }}
        page={safePage} pageCount={pageCount} pageSize={PAGE_SIZE} onPage={setPage}
      />

      {/* Vue imprimable — « Exporter PDF » passe par la boîte d'impression du navigateur */}
      {!printSnapshot&&<p className="cs-print-instruction hidden p-6 text-sm">Pour imprimer la vue filtrée, utilisez Exporter → Imprimer / PDF ou le raccourci Ctrl+P / Cmd+P dans Mes stations.</p>}
      {printSnapshot&&<div className="cs-print hidden p-6 text-slate-900">
        <h1 className="text-xl font-bold">BLACK BARIL — Mes stations · {printSnapshot.brandName}</h1>
        <p className="mt-1 text-xs text-slate-600">
          {printSnapshot.rows.length} station{printSnapshot.rows.length > 1 ? "s" : ""} ({printSnapshot.status.toLowerCase()})
          {printSnapshot.governorate !== "all" ? ` · gouvernorat : ${govOptions.find(o => o.value === printSnapshot.governorate)?.label ?? printSnapshot.governorate}` : ""}
          {printSnapshot.search !== "" ? ` · recherche « ${printSnapshot.search} »` : ""}
          {" "}— généré le {formatDateFr(printSnapshot.date)}
        </p>
        <table className="mt-4 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-b-2 border-slate-400 text-left">
              {["Code", "Nom", "Enseigne", "Gouvernorat", "Trafic", "Statut", "Services", "Vérification"].map((h) => (
                <th key={h} scope="col" className="px-2 py-1.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {printSnapshot.rows.map((s) => (
              <tr key={s.id} className="border-b border-slate-200 align-top">
                <td className="px-2 py-1 font-mono">{s.code}</td>
                <td className="px-2 py-1 font-medium">{s.name}</td>
                <td className="px-2 py-1">{s.brandName}</td>
                <td className="px-2 py-1">{nomGouvStation(s)} — {nomDelegStation(s)}</td>
                <td className="px-2 py-1 tabular-nums">{stationTrafficLabel(s)}</td>
                <td className="px-2 py-1">{STATUS_LABELS[s.status] ?? s.status}</td>
                <td className="px-2 py-1">{s.services.map((x) => SERVICE_LABELS[x] ?? x).join(", ") || "—"}</td>
                <td className="px-2 py-1">{formatDateFr(s.lastVerified)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[10px] text-slate-500">
          Source : référentiel BLACK BARIL — document généré depuis l&apos;onglet « Mes stations ».
        </p>
      </div>}

      <Dialog open={Boolean(cardDetailId)} onOpenChange={open=>{if(!open)setCardDetailId(null)}}><DialogContent className="bb-station-overview-modal"><DialogHeader><DialogTitle>Aperçu de la station</DialogTitle><DialogDescription>Exploitation, identité et environnement territorial · votre espace enseigne.</DialogDescription></DialogHeader>{network?.find(s=>s.id===cardDetailId)&&<StationOverview key={cardDetailId!} station={network.find(s=>s.id===cardDetailId)!} canEdit={canManageStation(session,network.find(s=>s.id===cardDetailId)?.brandSlug??null)} onSaved={handleSaved} onEdit={station=>{setCardDetailId(null);openEdit(station)}} onLocate={code=>{setCardDetailId(null);locate(code)}} onDrawer={id=>{setCardDetailId(null);setDetailId(id)}}/>}</DialogContent></Dialog>
      <StationEtatDialog station={etatStation} socle={session?.role === 'SUPER_ADMIN'} onClose={() => setEtatStation(null)} onSaved={station => handleSaved(station, false)} />
      <StationCompareDialog
        open={compareOpen}
        stations={compareSelection}
        canExport={canExport}
        onLocate={code=>{setCompareOpen(false);locate(code);toast('Comparateur fermé pour afficher la carte.',{action:{label:'Revenir au comparateur',onClick:()=>setCompareOpen(true)}})}}
        onRemove={station=>{toggleCompare(station);if(compareSelection.length<=2)setCompareOpen(false)}}
        onClose={() => setCompareOpen(false)}
        onOpenDetail={(id) => setDetailId(id)} // le comparateur reste ouvert derrière la fiche
        reseau={network} proximites={proximites} auteur={session?.name ?? 'Utilisateur'}
        espace={{ slug: session?.brandSlug ?? brandSlug, nom: ownBrandName }}
        onAdd={toggleCompare}
      />
      <StationDetailDialog
        presentation="drawer"
        stationId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(s) => { setDetailId(null); openEdit(s) }}
        onLocate={(code) => { setDetailId(null); locate(code) }}
        onCompare={toggleCompare}
        isStationPinned={(s) => compareIds.includes(s.id)}
      />
      <StationFormDialog
        open={formOpen}
        station={formStation}
        brandSlug={brandSlug}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  )
}
