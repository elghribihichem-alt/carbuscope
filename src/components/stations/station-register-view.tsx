'use client'

import {stationTrafficLabel} from '@/lib/station-source'
import { Fragment,useState, type ReactNode } from 'react'
import {ROAD_REFERENCES} from '@/lib/station-roads'
import {BrandLogo} from '@/components/shell/brand-logo'
import { monthsSince } from '@/components/settings/settings-shared'
import { PieChart, FileText, BarChart3, Table2, Map, ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Download, FileDown, FileSpreadsheet, Fuel, GitCompareArrows, MapPin, Pencil, Plus, Printer, Search, SearchX, SlidersHorizontal, X } from 'lucide-react'
import type { StationDTO } from '@/lib/types'
import { stationFieldKnown } from '@/lib/station-source'
import { nomDelegStation, nomGouvStation } from '@/lib/territoire/station'
import { casseNomStation } from '@/lib/libelles-station'
import { libelleDistance, positionApprochee, RAYON_PROCHE_KM, type ProximiteStation } from '@/lib/proximite-stations'
import { STATUS_LABELS, SERVICE_LABELS } from '@/lib/types'
import { num } from '@/lib/chart'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ServiceChips } from './service-chip'
import { formatDateFr } from './station-utils'
import {Maximize,Minimize} from 'lucide-react'
import {NetworkFullscreenContext,useNetworkFullscreen} from './network-fullscreen'

type RegisterProps = {
  /** Proximité concurrentielle par station (calculerProximites, sur tout le référentiel chargé). */
  proximites: Map<string, ProximiteStation>
  roadReferences:string[]
  districts:{id:string;name:string}[]
  district:string
  onDistrict:(value:string)=>void
  /** Options par code (R4c), libellées au nom de l'enseigne. */
  delegations:{value:string;label:string}[]
  delegation:string
  onDelegation:(value:string)=>void
  road:string
  onRoad:(value:string)=>void
  onCardDetail:(id:string)=>void
  renderOverview:(station:StationDTO)=>ReactNode
  representation: 'table' | 'map' | 'statistics'
  onRepresentation: (value: 'table' | 'map' | 'statistics') => void
  statisticsContent:(slots:{network:ReactNode;territory:ReactNode;features:ReactNode})=>ReactNode
  mapContent: ReactNode
  category: string
  onCategory: (value: string) => void
  service: string
  onService: (value: string) => void
  scopes: {key:string;label:string;count:number}[]
  scope:string
  onScope:(value:string)=>void
  canCreate:boolean
  canExport:boolean
  canEdit:(station:StationDTO)=>boolean
  brandName: string
  counts: { all: number; ACTIVE: number; RENOVATION: number; PROJECT: number; CLOSED: number; UNKNOWN?:number }
  tabs: { key: string; label: string; count: number }[]
  activeTab: string
  onTab: (value: string) => void
  search: string
  onSearch: (value: string) => void
  governorates: {value:string;label:string}[]
  governorate: string
  onGovernorate: (value: string) => void
  sort: string
  sortOptions: { value: string; label: string }[]
  onSort: (value: string) => void
  onColumnSort: (value: string) => void
  rows: StationDTO[]
  filteredCount: number
  selected: StationDTO[]
  onSelect: (station: StationDTO) => void
  onSelectPage: (checked: boolean) => void
  onClearSelection: () => void
  onExportSelection: () => void
  onCompare: () => void
  /** Rapport de réseau PDF sur la vue filtrée. */
  onRapport: () => void
  /** Fiches PDF des stations sélectionnées (une page par station). */
  onFichesPdf: () => void
  fichesEnCours: boolean
  maxCompare: number
  onDetail: (id: string) => void
  onEdit: (station: StationDTO) => void
  /** Ouvre le journal d'état de la station (établir ou changer l'état). */
  onEtat: (station: StationDTO) => void
  onLocate: (code: string) => void
  onCreate: () => void
  onCsv: () => void
  onExcel: () => void
  onPdf: () => void
  onReset: () => void
  maxTraffic: number
  page: number
  pageCount: number
  pageSize: number
  onPage: (page: number) => void
}

function StationStatus({ station }: { station: StationDTO }) {
  // Un statut jamais établi n'est pas un état : c'est un travail à faire. Gris, jamais vert.
  const aEtablir = station.status === 'UNKNOWN' || !stationFieldKnown(station, 'status')
  return <span className="bb-status" data-status={aEtablir ? 'UNKNOWN' : station.status}><span aria-hidden />{aEtablir ? 'À établir' : STATUS_LABELS[station.status] ?? station.status}</span>
}

// Libellé court dans la cellule ; le nom complet reste au survol.
const ENSEIGNE_COURTE: Record<string, string> = { totalenergies: 'Total', ola: 'OLA' }
function ConcurrenceCell({ station, proximite }: { station: StationDTO; proximite: ProximiteStation | undefined }) {
  if (!proximite) return positionApprochee(station)
    ? <span className="bb-cell-secondary" title="Position livrée par défaut ou partagée avec une autre station : non utilisée pour les distances.">Position approximative · à relever</span>
    : <span className="bb-cell-secondary">Position à compléter</span>
  const c = proximite.concurrent
  if (!c) return <span className="bb-cell-secondary">Aucun concurrent localisé</span>
  return <span className="bb-concurrence-cell" title={`${c.brandName} · ${c.name}${c.nonVerifie ? ' · état non vérifié' : ''}`}>
    <span className="bb-cell-primary"><BrandLogo slug={c.brandSlug} name={c.brandName} decorative className="bb-concurrence-logo" />{ENSEIGNE_COURTE[c.brandSlug ?? ''] ?? c.brandName} <strong>{libelleDistance(c.distanceKm)}</strong></span>
    <span className="bb-cell-secondary">{proximite.concurrents2km === 0 ? `Aucun à ${RAYON_PROCHE_KM} km` : `${proximite.concurrents2km} à ${RAYON_PROCHE_KM} km`} · {proximite.concurrents5km} à 5 km</span>
  </span>
}

const UN_AN_MS = 365 * 24 * 3600 * 1000
function VerificationCell({ station }: { station: StationDTO }) {
  const temps = station.lastVerified ? new Date(station.lastVerified).getTime() : Number.NaN
  const etat = Number.isNaN(temps) ? 'jamais' : Date.now() - temps > UN_AN_MS ? 'ancienne' : 'recente'
  const source = station.source?.provider ?? 'Source non renseignée'
  return <span className="bb-verification-cell" data-verification={etat}>
    <span className="bb-cell-primary">{etat === 'jamais' ? 'Jamais vérifiée' : formatDateFr(station.lastVerified)}{etat === 'ancienne' && <em> · à revérifier</em>}</span>
    <span className="bb-cell-secondary" title={station.verifiedBy || source}>{station.verifiedBy || source}</span>
  </span>
}

function RegisterColumn({ label, target, sort, onSort, className = '' }: { label: string; target: string; sort: string; onSort: (value: string) => void; className?: string }) {
  const active = sort.split('-')[0] === target.split('-')[0]
  const ascending = sort.endsWith('-asc')
  return <th scope="col" className={className} aria-sort={active ? ascending ? 'ascending' : 'descending' : 'none'}>
    <button type="button" onClick={() => onSort(target)} aria-label={`Trier par ${label}`}>
      {label}{active ? ascending ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden /> : <ArrowUpDown className="bb-sort-idle" aria-hidden />}
    </button>
  </th>
}

const NETWORK_VIEWS=[{id:'table',label:'Tableau',icon:Table2},{id:'map',label:'Carte',icon:Map},{id:'statistics',label:'Statistiques',icon:BarChart3}] as const

export function StationRegisterView(p: RegisterProps) {
  const representation=p.representation
  const changeRepresentation=p.onRepresentation
  const fullscreen=useNetworkFullscreen()
  // Vue unique en tableau (12 déc. 2026) : « Fiches » et « Par gouvernorat » retirées, les filtres couvrent ce besoin.
  const view='table'
  const [showSummary,setShowSummary] = useState(false)
  const [expandedId,setExpandedId]=useState<string|null>(null)
  const completeness=(station:StationDTO)=>25*([Boolean(station.photoUrl),station.services.length>=3,station.address.trim().length>5,monthsSince(station.lastVerified)<12].filter(Boolean).length)
  const groups=[{name:'',rows:p.rows}]
  const selectedIds = new Set(p.selected.map(s => s.id))
  const pageSelected = p.rows.filter(s => selectedIds.has(s.id)).length
  const headerChecked = pageSelected === 0 ? false : pageSelected === p.rows.length ? true : 'indeterminate'
  const hasFilters = p.search !== '' || p.governorate !== 'all' || p.activeTab !== 'all' || p.category !== 'all' || p.service !== 'all' || p.district!=='all' || p.delegation!=='all' || p.road!=='all'
  const compareAllowed = p.selected.length >= 2 && p.selected.length <= p.maxCompare

  const filterControls=[
<Fragment key="filter-0"><Select value={p.scope} onValueChange={p.onScope}>
        <SelectTrigger className="bb-filter bb-scope-filter" aria-label="Périmètre du référentiel"><Fuel aria-hidden/><SelectValue/></SelectTrigger>
        <SelectContent>{p.scopes.map(scope=><SelectItem key={scope.key} value={scope.key}>{scope.label} · {num(scope.count)}</SelectItem>)}</SelectContent>
      </Select></Fragment>,
<Fragment key="filter-1"><Select value={p.activeTab} onValueChange={p.onTab}>
        <SelectTrigger className="bb-filter" aria-label="Filtrer par statut"><SelectValue/></SelectTrigger>
        <SelectContent>{p.tabs.map(tab=><SelectItem key={tab.key} value={tab.key}>{tab.label} ({num(tab.count)})</SelectItem>)}</SelectContent>
      </Select></Fragment>,
<Fragment key="filter-2"><div className="bb-search">
        <Search aria-hidden /><Input value={p.search} onChange={e => p.onSearch(e.target.value)} placeholder="Adresse, nom ou référence…" aria-label="Rechercher une station" inputMode="search" />
        {p.search && <button type="button" onClick={() => p.onSearch('')} aria-label="Effacer la recherche"><X aria-hidden /></button>}
      </div></Fragment>,
<Fragment key="filter-3"><Select value={p.district} onValueChange={p.onDistrict}><SelectTrigger className="bb-filter" aria-label="Filtrer par district"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Tous les districts</SelectItem>{p.districts.map(d=><SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></Fragment>,
<Fragment key="filter-4"><Select value={p.governorate} onValueChange={p.onGovernorate}>
        <SelectTrigger className="bb-filter" aria-label="Filtrer par gouvernorat"><MapPin aria-hidden /><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Tous les gouvernorats</SelectItem>{p.governorates.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}</SelectContent>
      </Select></Fragment>,
<Fragment key="filter-5"><Select value={p.delegation} onValueChange={p.onDelegation}><SelectTrigger className="bb-filter" aria-label="Filtrer par délégation"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Toutes les délégations</SelectItem>{p.delegations.map(d=><SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}</SelectContent></Select></Fragment>,
<Fragment key="filter-6"><Select value={p.category} onValueChange={p.onCategory}>
        <SelectTrigger className="bb-filter" aria-label="Filtrer par catégorie"><SelectValue/></SelectTrigger>
        <SelectContent><SelectItem value="all">Toutes les catégories</SelectItem>{['A','B','C','D'].map(c=><SelectItem key={c} value={c}>Catégorie {c}</SelectItem>)}<SelectItem value="unrated">Non évaluées</SelectItem></SelectContent>
      </Select></Fragment>,
<Fragment key="filter-7"><Select value={p.service} onValueChange={p.onService}>
        <SelectTrigger className="bb-filter" aria-label="Filtrer par service"><SelectValue/></SelectTrigger>
        <SelectContent><SelectItem value="all">Tous les services</SelectItem>{Object.entries(SERVICE_LABELS).map(([key,label])=><SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
      </Select></Fragment>,
<Fragment key="filter-8"><Select value={p.road} onValueChange={p.onRoad}><SelectTrigger className="bb-filter" aria-label="Filtrer par réseau routier"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Tous les axes routiers</SelectItem><SelectItem value="unassigned">Rattachement non renseigné</SelectItem>{p.roadReferences.map(code=><SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent></Select></Fragment>,
<Fragment key="filter-9"><Select value={p.sortOptions.some(o => o.value === p.sort) ? p.sort : ''} onValueChange={p.onSort}>
        <SelectTrigger className="bb-filter" aria-label="Trier la liste"><SlidersHorizontal aria-hidden /><SelectValue placeholder="Tri personnalisé" /></SelectTrigger>
        <SelectContent>{p.sortOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select></Fragment>
]
  return <NetworkFullscreenContext.Provider value={fullscreen}><div className="bb-register bb-network-workspace cs-screen" data-register-view={representation === 'table' ? view : representation}>
    <div className="bb-page-heading">
      <div>
        <div className="bb-register-title-line"><h1>Mes stations<span className="bb-title-dot" aria-hidden /></h1><p className="bb-eyebrow">RÉFÉRENTIEL · {p.brandName}</p></div>
        <p className="bb-breadcrumb">Réseau réel en cours de constitution · fichier harmonisé fourni · vérification terrain à compléter.</p>
      </div>
      <div className="bb-heading-actions">
        <Button variant="ghost" className="bb-button bb-synthese-bouton" data-ouvert={showSummary} aria-expanded={showSummary} aria-controls="network-summary" onClick={()=>setShowSummary(value=>!value)}><PieChart aria-hidden/>Synthèse du réseau<ChevronDown className={showSummary?'rotate-180':''} aria-hidden/></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" className="bb-button" disabled={!p.canExport||p.filteredCount===0}><Download aria-hidden />Exporter<ChevronDown aria-hidden /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={p.onCsv}><FileDown aria-hidden />CSV · vue filtrée</DropdownMenuItem>
            <DropdownMenuItem onSelect={p.onExcel}><FileSpreadsheet aria-hidden />Excel XLSX · vue filtrée</DropdownMenuItem>
            <DropdownMenuItem onSelect={p.onRapport}><FileText aria-hidden />Rapport de réseau · PDF</DropdownMenuItem>
            <DropdownMenuItem onSelect={p.onPdf}><Printer aria-hidden />Imprimer la liste · vue filtrée</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {p.canCreate && <Button onClick={p.onCreate} className="bb-button bb-button-primary"><Plus aria-hidden />Ajouter une station</Button>}
      </div>
    </div>

    <div className="bb-network-viewbar"><div className="bb-network-tabs" role="tablist" aria-label="Vues de Mes stations" onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const index=NETWORK_VIEWS.findIndex(item=>item.id===representation),next=NETWORK_VIEWS[event.key==='Home'?0:event.key==='End'?NETWORK_VIEWS.length-1:(index+(event.key==='ArrowRight'?1:-1)+NETWORK_VIEWS.length)%NETWORK_VIEWS.length].id;changeRepresentation(next);requestAnimationFrame(()=>document.getElementById(`network-tab-${next}`)?.focus())}}}>
      {NETWORK_VIEWS.map(item=><button key={item.id} id={`network-tab-${item.id}`} type="button" role="tab" aria-selected={representation===item.id} aria-controls="network-view-panel" tabIndex={representation===item.id?0:-1} onClick={()=>changeRepresentation(item.id)}><item.icon aria-hidden/>{item.label}</button>)}
    </div>
      <Button variant="ghost" size="sm" className="bb-network-fullscreen" onClick={()=>void fullscreen.toggle()}>{fullscreen.fullScreen?<Minimize aria-hidden/>:<Maximize aria-hidden/>}{fullscreen.fullScreen?'Quitter le plein écran':'Plein écran'}</Button></div>
      <div id="network-view-panel" role="tabpanel" aria-labelledby={`network-tab-${representation}`}>
    <section id="network-summary" hidden={!showSummary} className="bb-network-summary" aria-label="Synthèse du périmètre sélectionné">
      {[
        { label: 'Stations du réseau', count: p.counts.all, note: p.counts.CLOSED > 0 ? `dont ${num(p.counts.CLOSED)} fermées` : 'Référentiel de l’enseigne', tone: 'ink', icon: true },
        { label: 'Actives documentées', count: p.counts.ACTIVE, note: p.counts.UNKNOWN?`${p.counts.UNKNOWN} états non renseignés`:'Stations actives', tone: 'sage' },
        { label: 'En rénovation', count: p.counts.RENOVATION, note: 'Évolution du réseau', tone: 'mineral' },
        { label: 'En projet', count: p.counts.PROJECT, note: 'Implantations à venir', tone: 'sand' },
      ].map(item => <div className={`bb-summary bb-summary-${item.tone}`} key={item.label}>
        <div className="bb-summary-label">{item.label}{item.icon && <Fuel aria-hidden />}</div>
        <p className="bb-summary-number">{num(item.count)}</p><p className="bb-summary-note">{item.note}</p>
      </div>)}
    </section>

    {representation!=='statistics'&&<div className="bb-register-toolbar">{filterControls}</div>}

    <div className="bb-results-caption" aria-live="polite"><span><span><strong>{num(p.filteredCount)}</strong> station{p.filteredCount !== 1 ? 's' : ''}{hasFilters ? ' correspondant aux filtres' : ` · réseau ${p.brandName}`}</span>{hasFilters&&<Button variant="ghost" className="bb-reset" onClick={p.onReset}><X aria-hidden/>Réinitialiser</Button>}</span><span className="bb-caption-hint">Sélectionnez 2 à {p.maxCompare} stations pour les comparer</span></div>

    {representation!=='statistics' && p.selected.length > 0 && <div className="bb-selection-bar" aria-label="Actions sur les stations sélectionnées">
      <strong aria-live="polite">{p.selected.length} sélectionnée{p.selected.length > 1 ? 's' : ''}</strong>
      <Button size="sm" variant="outline" disabled={!compareAllowed} onClick={p.onCompare}><GitCompareArrows aria-hidden />Comparer</Button>
      <Button size="sm" variant="outline" onClick={p.onFichesPdf} disabled={!p.canExport || p.fichesEnCours}><FileText aria-hidden />{p.fichesEnCours ? 'Fiches en cours…' : p.selected.length > 1 ? `Fiches PDF (${p.selected.length})` : 'Fiche PDF'}</Button>
      <Button size="sm" variant="outline" onClick={p.onExportSelection} disabled={!p.canExport}><FileDown aria-hidden />Excel</Button>
      {p.selected.length > p.maxCompare && <span>Comparaison limitée à {p.maxCompare} stations.</span>}
      <button type="button" className="bb-clear-selection" onClick={p.onClearSelection} aria-label="Effacer la sélection"><X aria-hidden /></button>
    </div>}

    <div hidden={representation!=='statistics'}>{p.statisticsContent({network:<>{filterControls[0]}{filterControls[1]}{filterControls[2]}</>,territory:<>{filterControls[3]}{filterControls[4]}{filterControls[5]}{filterControls[8]}</>,features:<>{filterControls[6]}{filterControls[7]}</>})}</div>
    {representation==='statistics'?null:representation === 'map' ? p.mapContent : p.filteredCount === 0 ? <div className="bb-empty" role="status"><SearchX aria-hidden /><h2>Aucune station trouvée</h2><p>Essayez un autre nom, gouvernorat ou statut.</p><Button variant="outline" onClick={p.onReset}>Réinitialiser les filtres</Button></div> : <>
      <div className="bb-table-frame">
        <div className="bb-table-scroll" role="region" aria-label="Tableau des stations" tabIndex={0}>
          <table className="bb-grid">
            <caption className="sr-only">Stations du réseau {p.brandName}. Sélection multiple pour export ou comparaison.</caption>
            <thead><tr>
              <th scope="col" className="bb-check-column"><Checkbox checked={headerChecked} onCheckedChange={checked => p.onSelectPage(checked === true)} aria-label="Sélectionner les stations de cette page" /></th>
              <RegisterColumn sort={p.sort} onSort={p.onColumnSort} label="Station" target="name-asc" className="bb-identity-column" />
              <RegisterColumn sort={p.sort} onSort={p.onColumnSort} label="Territoire" target="gov-asc" />
              <RegisterColumn sort={p.sort} onSort={p.onColumnSort} label="Statut" target="status-asc" />
              <RegisterColumn sort={p.sort} onSort={p.onColumnSort} label="Concurrence" target="rival-asc" />
              <th scope="col">Services</th>
              <RegisterColumn sort={p.sort} onSort={p.onColumnSort} label="Vérification" target="verified-desc" />
              <th scope="col" className="bb-actions-column">Actions</th>
            </tr></thead>
            <tbody>{p.rows.map(s => <Fragment key={s.id}><tr data-selected={selectedIds.has(s.id)}>
              <td className="bb-check-column"><Checkbox checked={selectedIds.has(s.id)} onCheckedChange={() => p.onSelect(s)} aria-label={`Sélectionner ${s.name}`} /></td>
              <td className="bb-identity-cell"><button type="button" onClick={() => p.onDetail(s.id)} aria-label={`Voir la fiche de ${s.name}`}>
                <BrandLogo slug={s.brandSlug} name={s.brandName} decorative className="bb-station-mark"/>
                <span><strong title={s.name}>{casseNomStation(s.name)}</strong><span className="bb-station-code">{s.code} · {s.brandName} · <span title={s.classification?`${s.classification.score}/100 · constat ${s.classification.assessedAt}`:'Aucune évaluation documentée'}>{s.classification?`Cat. ${s.classification.category}`:'Non évaluée'}</span></span></span>
              </button></td>
              <td><span className="bb-cell-primary">{nomGouvStation(s) || 'Non renseigné'}</span><span className="bb-cell-secondary">{nomDelegStation(s) || 'Délégation non renseignée'}</span></td>
              <td>{p.canEdit(s) ? <button type="button" className="bb-status-bouton" onClick={() => p.onEtat(s)} aria-label={`Établir l’état de ${s.name}`} title="Établir ou changer l’état · journal daté"><StationStatus station={s} /></button> : <StationStatus station={s} />}</td>
              <td><ConcurrenceCell station={s} proximite={p.proximites.get(s.id)} /></td>
              <td className="bb-services-cell"><ServiceChips services={s.services} max={3} /></td>
              <td><VerificationCell station={s} /></td>
              <td className="bb-actions-column"><div className="bb-row-actions">
                <button type="button" onClick={()=>setExpandedId(id=>id===s.id?null:s.id)} aria-expanded={expandedId===s.id} aria-controls={`station-nested-${s.id}`} aria-label={`${expandedId===s.id?'Replier':'Développer'} ${s.name}`} title="Aperçu imbriqué"><ChevronDown className={expandedId===s.id?'rotate-180':''} aria-hidden/></button>
                <button type="button" onClick={() => p.onLocate(s.code)} aria-label={`Voir ${s.name} sur la carte`} title="Voir sur la carte"><MapPin aria-hidden /></button>
                {p.canEdit(s) && <button type="button" onClick={() => p.onEdit(s)} aria-label={`Modifier ${s.name}`} title="Modifier la fiche"><Pencil aria-hidden /></button>}
                <button type="button" className="bb-open-action" onClick={() => p.onDetail(s.id)} aria-label={`Ouvrir la fiche de ${s.name}`} title="Ouvrir la fiche"><ArrowUpRight aria-hidden /></button>
              </div></td>
            </tr>{expandedId===s.id&&<tr className="bb-nested-row" id={`station-nested-${s.id}`}><td colSpan={8}>{p.renderOverview(s)}</td></tr>}</Fragment>)}</tbody>
          </table>
        </div>
      </div>

      <div className="bb-mobile-stations">{groups.map(group=><section className="bb-station-group" key={group.name}>{group.name && <h2>{group.name} <span>· {group.rows.length} sur cette page</span></h2>}<div className="bb-station-cards">{group.rows.map(s => <article className="bb-station-card" key={s.id}>
        <div className="bb-mobile-card-heading"><Checkbox checked={selectedIds.has(s.id)} onCheckedChange={() => p.onSelect(s)} aria-label={`Sélectionner ${s.name}`} /><button type="button" onClick={() => p.onCardDetail(s.id)} aria-label={`Consulter ${s.name}`}><strong>{casseNomStation(s.name)}</strong><span>{s.code}</span></button><StationStatus station={s} /></div>
        <p className="bb-card-brand"><BrandLogo slug={s.brandSlug} name={s.brandName} decorative/>{s.brandName} · {s.classification?`Catégorie ${s.classification.category}`:'Non évaluée'}</p>
        <p className="bb-mobile-location"><MapPin aria-hidden />{nomGouvStation(s)} · {nomDelegStation(s)}</p>
        <ServiceChips services={s.services} max={4} showLabels />
        <div className="bb-mobile-metrics"><span><strong>{stationTrafficLabel(s)}</strong> véh./jour</span><span>Vérification : {formatDateFr(s.lastVerified)}</span></div>
        <p className="bb-completeness" title="25 % par critère : photo, au moins 3 services, adresse de plus de 5 caractères, vérification de moins de 12 mois.">Complétude : <strong>{completeness(s)} %</strong></p>
        <div className="bb-mobile-actions"><Button variant="outline" onClick={() => p.onLocate(s.code)}><MapPin aria-hidden />Carte</Button>{p.canEdit(s) && <Button variant="outline" onClick={() => p.onEdit(s)}><Pencil aria-hidden />Modifier</Button>}<Button onClick={() => p.onCardDetail(s.id)}>Consulter<ArrowUpRight aria-hidden /></Button></div>
      </article>)}</div></section>)}</div>

      <nav className="bb-pagination" aria-label="Pagination des stations">
        <p>{p.page * p.pageSize + 1}–{Math.min((p.page + 1) * p.pageSize, p.filteredCount)} <span>sur {num(p.filteredCount)} stations</span></p>
        <div><Button variant="outline" size="icon" disabled={p.page === 0} onClick={() => p.onPage(p.page - 1)} aria-label="Page précédente"><ChevronLeft aria-hidden /></Button><span>Page <strong>{p.page + 1}</strong> sur {p.pageCount}</span><Button variant="outline" size="icon" disabled={p.page >= p.pageCount - 1} onClick={() => p.onPage(p.page + 1)} aria-label="Page suivante"><ChevronRight aria-hidden /></Button></div>
      </nav>
    </>}
    {representation === 'table' && <p className="bb-register-footnote">Complétude : photo, au moins 3 services, adresse renseignée et vérification de moins de 12 mois — 25 % par critère. Cet indicateur mesure les champs renseignés.</p>}
    {representation==='table'&&<p className="bb-register-footnote">Concurrence : station d’une autre enseigne la plus proche, en distance directe, parmi toutes les stations du référentiel accessible ; les stations dont l’état n’est pas établi sont comptées comme présentes. Le temps d’accès par la route se consulte dans Concurrence › Proximité.</p>}
    </div>
  </div></NetworkFullscreenContext.Provider>
}
