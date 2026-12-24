'use client'

import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import { Route, BarChart3, ChevronDown, CircleDashed, FileText, ChevronLeft, ChevronRight, Download, GitCompareArrows, Info, Map, Maximize, Minimize, RefreshCw, Search, Table2, Wrench, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { allows } from '@/lib/tenant/matrix-policy'
import { analyzeCompetition, comparisonBrand, competitionLocated, competitionTargets, defaultCompetitionFilters, NETWORK_BRANDS, selectCompetitionStations, type CompetitionFilters, type CompetitionReference } from '@/lib/competition'
import { SERVICE_LABELS, STATUS_LABELS, type StationDTO } from '@/lib/types'
import { stationFieldKnown } from '@/lib/station-source'
import { BrandLogo, brandMapColor } from '@/components/shell/brand-logo'
import { ModuleTabs } from '@/components/shell/module-tabs'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { NetworkFullscreenContext, useNetworkFullscreen } from '@/components/stations/network-fullscreen'
import { StationDetailDialog } from '@/components/stations/station-detail-dialog'
import { StationCompareDialog, MAX_COMPARE_STATIONS } from '@/components/stations/station-compare-dialog'
import { LocalAccess } from './local-access'
import { ConcurrenceParAxe } from './par-axe'
import { analyserTrous, SITUATIONS, SEUIL_DOMINATION, type SituationDelegation } from '@/lib/trous-reseau'
import { libelleDistance, positionExploitable } from '@/lib/proximite-stations'
import { CLASSES, nomsDesClasses } from '@/lib/station-classification'
import { casseNomStation } from '@/lib/libelles-station'
import { genererConstats, lecturePresence, mediane } from '@/lib/constats-concurrence'
import { codeGouvStation, dansDistrict, nomDelegStation, nomGouvStation } from '@/lib/territoire/station'
import styles from './competition.module.css'

const NetworkMap = dynamic(() => import('@/components/stations/network-map-workspace').then(m => m.NetworkMapWorkspace), { ssr: false, loading: () => <p role="status" className={styles.notice}>Chargement de la carte…</p> })
const MiniMap = dynamic(() => import('@/components/stations/station-mini-map'), { ssr: false, loading: () => <p>Chargement du plan…</p> })
const EditStation = dynamic(() => import('@/components/stations/station-form-dialog').then(m => m.StationFormDialog), { ssr: false })
const views = [{ id: 'overview', label: 'Synthèse', icon: BarChart3 }, { id: 'trous', label: 'Trous du réseau', icon: CircleDashed }, { id: 'axes', label: 'Par axe', icon: Route }, { id: 'nearby', label: 'Proximité', icon: Table2 }, { id: 'map', label: 'Carte', icon: Map }, { id: 'services', label: 'Services', icon: Wrench }, { id: 'method', label: 'Méthode & sources', icon: Info }]
const n = (value: number | null, digits = 0) => value === null ? '—' : value.toLocaleString('fr-FR', { maximumFractionDigits: digits })
const brandName = (slug: string) => NETWORK_BRANDS[slug as keyof typeof NETWORK_BRANDS] ?? slug
const km = (value: number | null) => value === null ? 'Non calculable' : value < 1 ? `${n(value * 1000)} m` : `${n(value, 2)} km`
const pageSize = 20

export function CompetitionTab() {
  const session = useAppStore(s => s.session)
  return <CompetitionWorkspace key={`${session?.tenantId}:${session?.id}:${session?.matrix?.revision}`} />
}

function CompetitionWorkspace() {
  const session = useAppStore(s => s.session), fullscreen = useNetworkFullscreen()
  const [reference, setReference] = useState<CompetitionReference | null>(null), [revision, setRevision] = useState(0)
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [exporting, setExporting] = useState(false)
  const [filters, setFilters] = useState<CompetitionFilters>(defaultCompetitionFilters), [tab, setTab] = useState('overview')
  const [sort, setSort] = useState('count-desc'), [page, setPage] = useState(0), [expanded, setExpanded] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([]), [compareOpen, setCompareOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null), [focusCode, setFocusCode] = useState<string | null>(null)
  const [editStation, setEditStation] = useState<StationDTO | null>(null)
  const can = (module: 'competition' | 'stations', action: 'read' | 'export' = 'read') => session?.role === 'SUPER_ADMIN' || allows(session?.matrix, module, action)
  const update = (patch: Partial<CompetitionFilters>) => { setFilters(f => ({ ...f, ...patch })); setPage(0); setPageTrous(0); setExpanded(null); setFocusCode(null) }
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      fetch('/api/competition', { signal: controller.signal, cache: 'no-store' }).then(async response => {
        const data = await response.json()
        if (!response.ok) throw Error(data.error ?? 'Analyse indisponible.')
        return data as CompetitionReference
      }).then(data => {
        if (controller.signal.aborted) return
        setReference(data); setError(''); setLoading(false)
        setSelectedIds(ids => ids.filter(id => data.stations.some(s => s.id === id)))
      }).catch(reason => { if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : 'Analyse indisponible.'); setLoading(false) } })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [revision])

  const own = reference?.ownBrand ?? '', anchor = comparisonBrand(filters, own)
  const filtered = useMemo(() => reference ? selectCompetitionStations(reference.stations, filters, reference.ownBrand, reference.districts) : [], [reference, filters])
  const [situation, setSituation] = useState<SituationDelegation | 'all'>('all'), [pageTrous, setPageTrous] = useState(0), [delegationOuverte, setDelegationOuverte] = useState<string | null>(null)
  // Raccourci du tableau de bord : vue demandée (et gouvernorat), consommés une seule fois.
  const vueDemandee = useAppStore(s => s.nav['competition-view']), setNav = useAppStore(s => s.setNav)
  useEffect(() => {
    if (!vueDemandee) return
    const timer = setTimeout(() => {
      const governorate = useAppStore.getState().nav['competition-governorate']
      if (views.some(v => v.id === vueDemandee)) setTab(vueDemandee)
      if (governorate) setFilters(f => ({ ...f, governorate }))
      if (vueDemandee === 'trous') setSituation('ABSENTE')
      setNav('competition-view', ''); setNav('competition-governorate', '')
    }, 0)
    return () => clearTimeout(timer)
  }, [vueDemandee, setNav])
  const trous = useMemo(() => analyserTrous(filtered, anchor, reference?.stations.filter(s => s.brandSlug === anchor) ?? []), [filtered, anchor, reference])
  const [rapportEnCours, setRapportEnCours] = useState(false)
  async function rapportTrous(mode: 'detaille' | 'leger') {
    if (!reference || rapportEnCours) return
    setRapportEnCours(true)
    try {
      const { telechargerRapportTrous } = await import('@/lib/trous-reseau-pdf')
      const territoire = [reference.districts.find(d => d.id === filters.district)?.name, filters.governorate !== 'all' ? libelle(governors, filters.governorate) : null, filters.delegation !== 'all' ? libelle(delegations, filters.delegation) : null].filter(Boolean).join(' · ') || 'Tunisie entière'
      const etats = filters.status === 'operating' ? 'stations en service ou à l’état non établi' : filters.status === 'all' ? 'tous les états' : (STATUS_LABELS[filters.status] ?? filters.status).toLowerCase()
      const resultat = await telechargerRapportTrous({ analyse: trous, mode, ancreSlug: anchor, ancreNom: brandName(anchor), enseignesComparees: filters.rivals.filter(slug => slug !== anchor).map(brandName),
        perimetre: `${territoire} · ${etats}${filters.search ? ` · recherche « ${filters.search} »` : ''}`, chargeLe: reference.loadedAt, version: reference.version, auteur: session?.name ?? 'Utilisateur' })
      toast.success(`Rapport ${mode === 'detaille' ? 'détaillé' : 'léger'} prêt · ${resultat.sizeKb} Ko`)
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Rapport indisponible.') } finally { setRapportEnCours(false) }
  }
  const lignesTrous = useMemo(() => situation === 'all' ? trous.lignes : trous.lignes.filter(l => l.situation === situation), [trous, situation])
  const analysis = useMemo(() => analyzeCompetition(filtered, anchor, filters.radius), [filtered, anchor, filters.radius])
  const constats = useMemo(() => genererConstats(analysis, trous, anchor, brandName(anchor), filters.rivals, filters.radius), [analysis, trous, anchor, filters.rivals, filters.radius])
  const nomsClasses = useMemo(() => nomsDesClasses(reference?.stations), [reference])
  const mapStations = useMemo(() => filtered.filter(competitionLocated), [filtered])
  const selected = useMemo(() => reference?.stations.filter(s => selectedIds.includes(s.id)) ?? [], [reference, selectedIds])
  const sorted = useMemo(() => [...analysis.proximity].sort((a, b) => sort === 'name' ? a.station.name.localeCompare(b.station.name, 'fr') : sort === 'distance' ? (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.station.code.localeCompare(b.station.code) : (b.count ?? -1) - (a.count ?? -1) || a.station.code.localeCompare(b.station.code)), [analysis.proximity, sort])
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize)), safePage = Math.min(page, pageCount - 1), rows = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize)
  const district = reference?.districts.find(d => d.id === filters.district)
  // Référentiel territorial (R4c) : une option par code, libellée au nom de l'enseigne.
  const options = (paires: [string | null | undefined, string][]) => [...new globalThis.Map(paires.filter((p): p is [string, string] => !!p[0]))].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  const libelle = (liste: { value: string; label: string }[], value: string) => liste.find(o => o.value === value)?.label ?? value
  const territoryRows = (reference?.stations ?? []).filter(s => !district || dansDistrict(s, district))
  const governors = options(territoryRows.map(s => [codeGouvStation(s), nomGouvStation(s)]))
  const delegations = options(territoryRows.filter(s => filters.governorate === 'all' || codeGouvStation(s) === filters.governorate).map(s => [s.delegationCode, filters.governorate === 'all' ? `${nomDelegStation(s)} · ${nomGouvStation(s)}` : nomDelegStation(s)]))
  const roads = [...new Set((reference?.stations ?? []).flatMap(s => s.roadLinks?.map(r => r.code) ?? []))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  function toggle(station: StationDTO) {
    if (selectedIds.includes(station.id)) setSelectedIds(ids => ids.filter(id => id !== station.id))
    else if (selectedIds.length < MAX_COMPARE_STATIONS) setSelectedIds(ids => [...ids, station.id])
    else toast.info(`Le comparateur accueille ${MAX_COMPARE_STATIONS} stations au maximum.`)
  }
  function locate(code: string) { setDetailId(null); setCompareOpen(false); setFocusCode(code); setTab('map') }
  async function download(format: 'json' | 'csv') {
    if (!reference || !can('competition', 'export') || loading || error) return
    setExporting(true)
    try {
      const response = await fetch('/api/competition/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filters, format, expectedVersion: reference.version }) })
      if (!response.ok) throw Error((await response.json()).error ?? 'Export indisponible.')
      const url = URL.createObjectURL(await response.blob()), link = document.createElement('a')
      link.href = url; link.download = `black-baril-concurrence-${own}-${new Date().toISOString().slice(0, 10)}.${format}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Export indisponible.') } finally { setExporting(false) }
  }
  const openDetail = (id: string) => { if (can('stations')) setDetailId(id); else toast.info('La consultation du dossier station doit être autorisée dans la Matrice.') }

  return <NetworkFullscreenContext.Provider value={fullscreen}><section className={`bb-register ${styles.root} ${fullscreen.fullScreen ? styles.full : ''}`} aria-label="Analyse de la concurrence">
    <header className={`bb-page-heading ${styles.heading}`}>
      <div><div className="bb-register-title-line"><h1>Concurrence<span className="bb-title-dot" aria-hidden /></h1><p className="bb-eyebrow">INTELLIGENCE RÉSEAU · {own ? brandName(own) : 'Votre espace'}</p></div><p className="bb-breadcrumb">Comparer la présence, la proximité et les services sur votre référentiel documenté.</p></div>
      <div className="bb-heading-actions"><Button variant="outline" size="sm" disabled={loading} onClick={() => setRevision(v => v + 1)}><RefreshCw className={loading ? 'animate-spin' : ''} aria-hidden />Actualiser</Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={!reference || !can('competition', 'export') || loading || exporting || Boolean(error)}><Download aria-hidden />Exporter<ChevronDown aria-hidden /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => void download('json')}>Dossier d’analyse · JSON</DropdownMenuItem><DropdownMenuItem onSelect={() => void download('csv')}>Proximité · CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        <Button variant="outline" size="sm" onClick={fullscreen.toggle}><Maximize aria-hidden />Plein écran</Button>
      </div>
    </header>
    {fullscreen.fullScreen && <Button className={styles.exit} variant="outline" size="sm" onClick={fullscreen.toggle}><Minimize aria-hidden />Quitter</Button>}
    <ModuleTabs value={tab} onChange={value => { setTab(value); setExpanded(null) }} items={views} label="Vues de Concurrence">
      {error && <div className={styles.error} role="alert">{error} {reference ? 'Dernier référentiel chargé conservé ; export suspendu.' : ''} <button onClick={() => setRevision(v => v + 1)}>Réessayer</button></div>}
      {!reference ? <p className={styles.notice} role="status">{loading ? 'Chargement du référentiel de votre enseigne…' : 'Le référentiel ne peut pas être chargé.'}</p> : <>
        <div className={styles.filters} role="group" aria-label="Filtres communs de concurrence">
          <label>Réseau de référence<select aria-label="Réseau de référence" value={filters.reference} onChange={e => update({ reference: e.target.value as CompetitionFilters['reference'] })}><option value="own">{brandName(own)} · mon enseigne</option>{Object.entries(NETWORK_BRANDS).filter(([slug]) => slug !== own).map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select></label>
          <label>District<select aria-label="District" value={filters.district} onChange={e => update({ district: e.target.value, governorate: 'all', delegation: 'all' })}><option value="all">Tous les districts</option>{reference.districts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label>Gouvernorat<select aria-label="Gouvernorat" value={filters.governorate} onChange={e => update({ governorate: e.target.value, delegation: 'all' })}><option value="all">Tous les gouvernorats</option>{governors.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}</select></label>
          <label>Délégation<select aria-label="Délégation" value={filters.delegation} onChange={e => update({ delegation: e.target.value })}><option value="all">Toutes les délégations</option>{delegations.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>
          <label>Rayon à vol d’oiseau<div className={styles.radius}><input key={filters.radius} aria-label="Rayon d’analyse en kilomètres" type="number" min="0.5" max="50" step="0.5" defaultValue={filters.radius} onBlur={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= .5 && value <= 50) update({ radius: value }); else { e.currentTarget.value = String(filters.radius); toast.info('Choisissez un rayon entre 0,5 et 50 km.') } }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /><span>km</span><input aria-label="Ajuster le rayon" type="range" min="0.5" max="50" step="0.5" value={filters.radius} style={{ '--rayon-pct': `${(filters.radius - 0.5) / 49.5 * 100}%` } as CSSProperties} onChange={e => update({ radius: Number(e.target.value) })} /></div></label>
          <label>Recherche<div className={styles.search}><Search aria-hidden /><input placeholder="Station, adresse, référence…" value={filters.search} onChange={e => update({ search: e.target.value })} /></div></label>
          <label>État<select aria-label="État" value={filters.status} onChange={e => update({ status: e.target.value as CompetitionFilters['status'] })}><option value="operating">En service ou état à confirmer</option><option value="all">Tous les états</option>{Object.entries(STATUS_LABELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Classe<select aria-label="Classe" value={filters.category} onChange={e => update({ category: e.target.value as CompetitionFilters['category'] })}><option value="all">Toutes les classes</option>{CLASSES.map(c => <option key={c} value={c}>{c} · {nomsClasses[c]}</option>)}<option value="unrated">Non classées</option></select></label>
          <label>Service<select aria-label="Service" value={filters.service} onChange={e => update({ service: e.target.value })}><option value="all">Tous les services</option>{Object.entries(SERVICE_LABELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Réseau routier<select aria-label="Réseau routier" value={filters.road} onChange={e => update({ road: e.target.value })}><option value="all">Tous les axes</option>{roads.map(road => <option key={road}>{road}</option>)}<option value="unassigned">Non rattachées</option></select></label>
        </div>
        <div className={styles.brandFilters} role="group" aria-label="Enseignes de comparaison"><span>Comparer à</span>{Object.entries(NETWORK_BRANDS).filter(([slug]) => slug !== anchor).map(([slug, name]) => <label key={slug} data-own={slug === own}><input className={styles.check} type="checkbox" checked={filters.rivals.includes(slug as CompetitionFilters['rivals'][number])} onChange={e => update({ rivals: e.target.checked ? [...filters.rivals.filter(s => s !== slug), slug as CompetitionFilters['rivals'][number]] : filters.rivals.filter(s => s !== slug) })} /><BrandLogo slug={slug} name={name} decorative />{name}{slug === own ? ' · mon enseigne' : ''}</label>)}<Button variant="outline" size="sm" className={styles.reinit} onClick={() => { update(defaultCompetitionFilters()); setSort('count-desc') }}><RefreshCw aria-hidden />Réinitialiser</Button></div>
        <div className={styles.caption} aria-live="polite"><span><strong>{n(analysis.total)}</strong> stations dans le résultat · référence : <strong>{brandName(anchor)}</strong> · {n(analysis.missingPositions)} position(s) à relever, hors calcul des distances · {loading ? 'Actualisation…' : `Chargé le ${new Date(reference.loadedAt).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })}`}</span><span>Le rayon s’applique à la proximité ; les effectifs territoriaux suivent les filtres.</span></div>
        {reference.restricted && <p className={styles.notice}><Info aria-hidden />{reference.scopeLabel}. Les résultats décrivent ce périmètre autorisé, pas le marché national.</p>}
        {anchor !== own && <p className={styles.notice}>Étude centrée sur {brandName(anchor)}. Votre espace reste celui de {brandName(own)} ; aucune donnée privée d’une autre enseigne n’est consultée.</p>}
        {tab === 'overview' && <div className={styles.body}>
          {(() => { const p = lecturePresence(analysis, anchor, filters.rivals), med = mediane(analysis.proximity.flatMap(r => r.distanceKm === null ? [] : [r.distanceKm])), proches = analysis.proximity.filter(r => r.distanceKm !== null && r.distanceKm < 1).length; return <div className={styles.metrics}>
            <Metric label={`Stations ${brandName(anchor)}`} value={n(analysis.mine)} hint={p.rang ? `${p.rang === 1 ? '1re' : `${p.rang}e`} enseigne sur ${p.enseignes} · ${n(analysis.rivals)} concurrentes` : `${n(analysis.rivals)} concurrentes`} />
            <Metric label="Part de présence" value={p.part === null ? '—' : `${n(p.part, 1)} %`} hint={p.leader ? `${p.leader.nom} mène avec ${n(p.leader.nombre)} stations` : 'Première enseigne du périmètre'} />
            <Metric label="Concurrent le plus proche · médiane" value={med === null ? '—' : libelleDistance(med)} hint={`${n(proches)} station${proches > 1 ? 's' : ''} avec un concurrent à moins de 1 km`} />
            <Metric label="Délégations absentes" value={n(trous.totaux.ABSENTE)} hint={`${n(trous.totaux.DOMINEE)} dominées · ${n(trous.totaux.SEULE)} où l’enseigne est seule`} />
          </div> })()}
          <article className={`${styles.panel} ${styles.constats}`}><p className={styles.eyebrow}>CE QU’IL FAUT RETENIR</p><h2>Constats du périmètre</h2><p className={styles.help}>Calculés à partir des filtres en cours. Chaque constat renvoie à la vue qui le détaille.</p>
            <ul>{constats.map((c, i) => <li key={i} data-ton={c.ton}><span aria-hidden className={styles.constatMarque} /><div><strong>{c.titre}</strong><p>{c.texte}</p></div>{c.vue && <Button variant="ghost" size="sm" onClick={() => setTab(c.vue!)}>Détail<ChevronRight aria-hidden /></Button>}</li>)}</ul>
          </article>
          <div className={styles.overview}><article className={styles.panel}><p className={styles.eyebrow}>PRÉSENCE DES ENSEIGNES</p><h2>Répartition du réseau recensé</h2><p className={styles.help}>Part du nombre de stations dans le résultat filtré. Aucune part des ventes n’est déduite.</p><div className={styles.brandChart}>{analysis.brands.filter(b => b.slug === anchor || filters.rivals.includes(b.slug as CompetitionFilters['rivals'][number])).map(b => <div className={styles.brandRow} key={b.slug} data-own={b.slug === own}><BrandLogo slug={b.slug} name={b.name} decorative /><div><strong>{b.name}{b.slug === own && <small>Mon enseigne</small>}{b.slug === anchor && <small>Référence</small>}</strong><div className={styles.track}><i style={{ width: `${b.share ?? 0}%`, background: brandMapColor(b.slug) }} /></div><span>{n(b.active)} actives déclarées · {n(b.count - b.statusKnown)} états inconnus</span></div><b>{n(b.count)}<small>{n(b.share, 1)} %</small></b></div>)}</div></article>
            <article className={styles.panel}><p className={styles.eyebrow}>LECTURE TERRITORIALE</p><h2>Présence par gouvernorat</h2><p className={styles.help}>Cliquez sur un territoire pour examiner ses stations de référence et leur voisinage.</p><div className={styles.scroll}><table className={styles.table}><thead><tr><th>Gouvernorat</th><th>{brandName(anchor)}</th><th>Autres retenues</th><th>Part {brandName(anchor)}</th></tr></thead><tbody>{analysis.territories.map(g => { const part = g.mine + g.rivals ? g.mine * 100 / (g.mine + g.rivals) : 0; return <tr key={g.code ?? g.name}><td><button disabled={!g.code} onClick={() => { if (g.code) update({ governorate: g.code, delegation: 'all' }); setTab('nearby') }}>{g.name}</button></td><td className={styles.nombre}>{n(g.mine)}</td><td className={styles.nombre}>{n(g.rivals)}</td><td><span className={styles.part}><i style={{ width: `${part}%`, background: brandMapColor(anchor) }} /></span><small className={styles.partValeur}>{n(part)} %</small></td></tr> })}</tbody></table>{!analysis.total && <Empty />}</div></article></div>
          <p className={styles.help}>{n(analysis.unknownStatus)} états inconnus. Un résultat faible peut refléter un recensement incomplet ; il ne démontre pas une zone blanche ou une opportunité commerciale.</p>
        </div>}
        {tab === 'nearby' && <div className={styles.body}>
          <div className={styles.tableTools}><div><h2>Voisinage de {brandName(anchor)}</h2><p className={styles.help}>Le plus proche est recherché parmi les enseignes et stations filtrées ; il peut être hors du rayon.</p></div><label>Trier<select aria-label="Tri de proximité" value={sort} onChange={e => { setSort(e.target.value); setPage(0) }}><option value="count-desc">Nombre de voisins décroissant</option><option value="distance">Distance croissante</option><option value="name">Nom de station</option></select></label></div>
          <div className={styles.scroll}><table className={styles.table}><thead><tr><th aria-label="Sélection" /><th aria-label="Développer" /><th><button onClick={() => { setSort('name'); setPage(0) }}>Station de référence</button></th><th>Gouvernorat / délégation</th><th>Plus proche dans la sélection</th><th><button onClick={() => { setSort('distance'); setPage(0) }}>Distance directe</button></th><th><button onClick={() => { setSort('count-desc'); setPage(0) }}>Voisins ≤ {n(filters.radius, 1)} km</button></th></tr></thead><tbody>{rows.map(row => <Fragment key={row.station.id}><tr data-expanded={expanded === row.station.id}>
            <td><input className={styles.check} type="checkbox" aria-label={`Sélectionner ${row.station.name}`} checked={selectedIds.includes(row.station.id)} onChange={() => toggle(row.station)} /></td>
            <td><button className={styles.chevron} aria-label={`${expanded === row.station.id ? 'Replier' : 'Développer'} ${row.station.name}`} aria-expanded={expanded === row.station.id} aria-controls={`competition-${row.station.id}`} onClick={() => setExpanded(expanded === row.station.id ? null : row.station.id)}><ChevronRight className={expanded === row.station.id ? styles.rotated : ''} aria-hidden /></button></td>
            <td><StationLabel station={row.station} onClick={() => openDetail(row.station.id)} /><small>{row.station.code}</small></td><td>{nomGouvStation(row.station) || 'Non renseigné'}<small>{nomDelegStation(row.station) || 'Délégation non renseignée'}</small></td>
            <td>{row.nearest ? <StationLabel station={row.nearest} onClick={() => openDetail(row.nearest!.id)} /> : row.reason === 'UNLOCATED' ? 'Position à relever' : 'Aucun candidat géolocalisé'}</td>
            <td>{km(row.distanceKm)}{row.distanceKm !== null && row.distanceKm > filters.radius && <small>Hors rayon</small>}</td><td>{n(row.count)}</td>
          </tr>{expanded === row.station.id && <tr className={styles.nested}><td colSpan={7}><div id={`competition-${row.station.id}`} className={styles.detail}>
            <section><p className={styles.eyebrow}>STATION DE RÉFÉRENCE</p><h3>{row.station.name}</h3><p>{row.station.address || 'Adresse non renseignée'}</p><p>État : {stationFieldKnown(row.station, 'status') ? STATUS_LABELS[row.station.status] : 'Non renseigné'}</p><Source station={row.station} /><Button size="sm" variant="outline" disabled={!competitionLocated(row.station)} onClick={() => locate(row.station.code)}><Map aria-hidden />Voir sur la carte</Button></section>
            <section><p className={styles.eyebrow}>DIFFÉRENCES DOCUMENTÉES</p>{row.nearest ? <><h3>{row.nearest.brandName} · {row.nearest.name}</h3><p>{km(row.distanceKm)} à vol d’oiseau · {n(row.count)} station(s) dans le rayon</p><p>Présents chez le voisin, absents documentés à la référence :</p><ServiceList slugs={row.rivalServices} /><p>Présents à la référence, absents documentés chez le voisin :</p><ServiceList slugs={row.ownServices} /><p className={styles.help}>Une absence non documentée n’est jamais interprétée comme un service manquant.</p><Source station={row.nearest} /><Button size="sm" variant="outline" onClick={() => toggle(row.nearest!)}><GitCompareArrows aria-hidden />{selectedIds.includes(row.nearest.id) ? 'Retirer du comparateur' : 'Ajouter au comparateur'}</Button></> : <p>{row.reason === 'UNLOCATED' ? 'Une position exploitable est nécessaire pour chercher les voisins.' : 'La sélection ne contient aucun voisin géolocalisé. Cela ne démontre pas son absence sur le terrain.'}</p>}</section>
            <section>{competitionLocated(row.station) ? <MiniMap station={row.station} nearby={row.nearest ? [row.nearest] : []} /> : <p>Position non exploitable</p>}<LocalAccess key={`${row.station.id}:${reference.version}:${JSON.stringify(filters)}`} station={row.station} targets={competitionTargets(row, filtered, filters.radius)} expectedVersion={reference.version} /></section>
          </div></td></tr>}</Fragment>)}</tbody></table>{!rows.length && <Empty />}</div>
          <div className={styles.pagination}><span>{n(sorted.length)} stations de référence · page {safePage + 1} / {pageCount}</span><Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Page précédente"><ChevronLeft /></Button><Button variant="outline" size="sm" disabled={safePage + 1 >= pageCount} onClick={() => setPage(safePage + 1)} aria-label="Page suivante"><ChevronRight /></Button></div>
        </div>}
        {tab === 'map' && <div className={styles.map}><NetworkMap stations={mapStations} ownBrandSlug={own} focusCode={focusCode} selected={selected} onToggleSelection={toggle} onSelectMany={stations => { setSelectedIds(ids => [...new Set([...ids, ...stations.map(s => s.id)])].slice(0, MAX_COMPARE_STATIONS)); toast.info(`Sélection limitée à ${MAX_COMPARE_STATIONS} stations pour le comparateur.`) }} onDetail={openDetail} analysisRadiusKm={filters.radius} onAnalysisRadiusChange={radius => update({ radius })} /></div>}
        {tab === 'services' && <div className={styles.body}><div className={styles.tableTools}><div><h2>Équipement documenté des réseaux</h2><p className={styles.help}>{brandName(anchor)} face aux autres enseignes sélectionnées. Les taux excluent les réponses inconnues ; les effectifs restent visibles.</p></div></div><div className={styles.scroll}><table className={styles.table}><thead><tr><th>Service</th><th>{brandName(anchor)}</th><th>Autres retenues</th><th>Écart (points)</th></tr></thead><tbody>{analysis.services.map(service => <tr key={service.slug}><td>{SERVICE_LABELS[service.slug] ?? service.slug}</td><td><Coverage value={service.mine} color="var(--bb-accent,#087f8c)" /></td><td><Coverage value={service.rivals} color="#688596" /></td><td>{service.gap === null ? 'Non comparable' : `${service.gap > 0 ? '+' : ''}${n(service.gap, 1)}`}<small>{service.gap === null ? 'Données documentées insuffisantes' : 'Effectifs potentiellement différents'}</small></td></tr>)}</tbody></table></div><p className={styles.help}>Un écart décrit les fiches renseignées. Il ne suffit pas à conclure à une supériorité commerciale du réseau.</p></div>}
        {tab === 'trous' && <div className={styles.body}>
          <div className={styles.tableTools}><div><h2>Trous du réseau · {brandName(anchor)}</h2><p className={styles.help}>Chaque délégation où une station est recensée, classée selon la présence de {brandName(anchor)} face aux enseignes comparées. Les filtres ci-dessus s’appliquent. Une délégation sans aucune station relève des Zones blanches d’Opportunity Radar.</p></div>
            {can('competition', 'export') && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={rapportEnCours || !trous.lignes.length}><FileText aria-hidden />{rapportEnCours ? 'Rapport en cours…' : 'Rapport PDF'}<ChevronDown aria-hidden /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void rapportTrous('detaille')}>Rapport détaillé · une fiche cartographiée par délégation absente ou dominée</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void rapportTrous('leger')}>Rapport léger · synthèse, carte nationale et tableaux</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>}
          </div>
          <div className={styles.situations} role="group" aria-label="Filtrer par situation">
            {(Object.keys(SITUATIONS) as SituationDelegation[]).map(key => <button key={key} type="button" data-situation={key} aria-pressed={situation === key} onClick={() => { setSituation(situation === key ? 'all' : key); setPageTrous(0) }}><strong>{n(trous.totaux[key])}</strong><span>{SITUATIONS[key].libelle}</span><small>{SITUATIONS[key].aide}</small></button>)}
          </div>
          {(() => { const pages = Math.max(1, Math.ceil(lignesTrous.length / pageSize)), p = Math.min(pageTrous, pages - 1), visibles = lignesTrous.slice(p * pageSize, (p + 1) * pageSize); return <>
          <div className={styles.scroll}><table className={styles.table}><caption className="sr-only">Délégations et présence de {brandName(anchor)} face aux enseignes comparées</caption><thead><tr><th aria-label="Développer" /><th>Gouvernorat</th><th>Délégation</th><th>Situation</th><th>{brandName(anchor)}</th><th>Concurrents</th><th>{brandName(anchor)} la plus proche</th><th aria-label="Carte" /></tr></thead><tbody>
            {visibles.map(l => <Fragment key={l.cle}><tr data-expanded={delegationOuverte === l.cle}>
              <td><button className={styles.chevron} aria-label={`${delegationOuverte === l.cle ? 'Replier' : 'Développer'} ${l.delegation}`} aria-expanded={delegationOuverte === l.cle} aria-controls={`trou-${l.cle}`} onClick={() => setDelegationOuverte(delegationOuverte === l.cle ? null : l.cle)}><ChevronRight className={delegationOuverte === l.cle ? styles.rotated : ''} aria-hidden /></button></td>
              <td>{l.gouvernorat}</td><td>{l.delegation}{l.nonVerifiees > 0 && <small>{l.nonVerifiees} état{l.nonVerifiees > 1 ? 's' : ''} non établi{l.nonVerifiees > 1 ? 's' : ''}</small>}</td>
              <td><span className={styles.situation} data-situation={l.situation}>{SITUATIONS[l.situation].libelle}</span></td>
              <td className={styles.nombre}>{n(l.reference)}</td>
              <td><span className={styles.nombre}>{n(l.concurrents)}</span>{l.parEnseigne.length > 0 && <span className={styles.parEnseigne}>{l.parEnseigne.map(e => <span key={e.slug} title={`${e.nom} : ${e.nombre}`}><BrandLogo slug={e.slug} name={e.nom} decorative />{e.nombre}</span>)}</span>}</td>
              <td>{l.plusProche ? <>{libelleDistance(l.plusProche.distanceKm)}<small>{l.plusProche.nom} · {l.plusProche.code}</small></> : l.situation === 'ABSENTE' || l.situation === 'DOMINEE' ? <small>Non calculable</small> : '—'}</td>
              <td>{l.codeRepere && <Button variant="ghost" size="sm" onClick={() => locate(l.codeRepere!)}><Map aria-hidden />Carte</Button>}</td>
            </tr>{delegationOuverte === l.cle && <tr className={styles.nested}><td colSpan={8}><div id={`trou-${l.cle}`} className={styles.trouDetail}>
              <section aria-label={`Stations de ${l.delegation}`}><p className={styles.eyebrow}>{l.stations.length} STATION{l.stations.length > 1 ? 'S' : ''} DANS LA DÉLÉGATION</p>
                <table className={styles.trouStations}><thead><tr><th>Station</th><th>État</th><th>Services</th><th>{brandName(anchor)} la plus proche</th><th aria-label="Dossier" /></tr></thead><tbody>
                  {l.stations.map(({ station: st, ancreKm }) => { const aEtablir = st.status === 'UNKNOWN' || !stationFieldKnown(st, 'status'); return <tr key={st.id} data-reference={st.brandSlug === anchor}>
                    <td><span className={styles.trouNom}><BrandLogo slug={st.brandSlug} name={st.brandName} decorative /><span>{casseNomStation(st.name)}<small>{st.brandName} · {st.code}</small></span></span></td>
                    <td><span className={styles.etat} data-etat={aEtablir ? 'UNKNOWN' : st.status}>{aEtablir ? 'À établir' : STATUS_LABELS[st.status] ?? st.status}</span></td>
                    <td>{stationFieldKnown(st, 'services') || st.services.length ? n(st.services.length) : <small>Non renseignés</small>}</td>
                    <td>{st.brandSlug === anchor ? <small>Station de référence</small> : ancreKm === null ? <small>Position à compléter</small> : libelleDistance(ancreKm)}</td>
                    <td><Button variant="ghost" size="sm" onClick={() => openDetail(st.id)}>Dossier</Button></td>
                  </tr> })}
                </tbody></table>
              </section>
              <section className={styles.trouCarte}>{(() => { const points = [...l.stations.map(x => x.station).filter(positionExploitable), ...(l.stationAncre && !l.stations.some(x => x.station.id === l.stationAncre!.id) ? [l.stationAncre] : [])]; return points.length ? <MiniMap station={points[0]} nearby={points.slice(1)} sansSelection /> : <p className={styles.help}>Aucune position exploitable dans cette délégation.</p> })()}
                <p className={styles.help}>Couleur = enseigne ; un chiffre sur un repère = plusieurs stations aux mêmes coordonnées dans le fichier source.{l.stationAncre && !l.stations.some(x => x.station.id === l.stationAncre!.id) ? ` La station ${brandName(anchor)} la plus proche (${l.stationAncre.name}) est ajoutée à la carte.` : ''}</p></section>
            </div></td></tr>}</Fragment>)}
          </tbody></table>{!visibles.length && <Empty />}</div>
          <div className={styles.pagination}><span>{n(lignesTrous.length)} délégations{situation !== 'all' ? ` · ${SITUATIONS[situation].libelle.toLowerCase()}` : ''} · page {p + 1} / {pages}</span><Button variant="outline" size="sm" disabled={p === 0} onClick={() => setPageTrous(p - 1)} aria-label="Page précédente"><ChevronLeft /></Button><Button variant="outline" size="sm" disabled={p + 1 >= pages} onClick={() => setPageTrous(p + 1)} aria-label="Page suivante"><ChevronRight /></Button></div></> })()}
          <p className={styles.help}>« Dominée » : concurrents au moins {SEUIL_DOMINATION} fois plus nombreux que {brandName(anchor)} dans la délégation. La distance part du centre des stations concurrentes de la délégation vers la station {brandName(anchor)} la plus proche, à vol d’oiseau, dans tout le réseau. Les comptes sont des nombres de stations, jamais des ventes ; les états non établis sont comptés comme présents.{trous.sansDelegation > 0 ? ` ${n(trous.sansDelegation)} station(s) sans délégation renseignée ne sont pas classées.` : ''}</p>
        </div>}
        {tab === 'axes' && <ConcurrenceParAxe stations={filtered} ancre={anchor} enseignes={filters.rivals} nomEnseigne={brandName} onDossier={openDetail} onCarte={locate} peutExporter={can('competition', 'export')} />}
        {tab === 'method' && <div className={`${styles.body} ${styles.method}`}>
          <article className={styles.panel}><h2>Ce que mesure cette analyse</h2><p>Les effectifs proviennent du référentiel partagé, enrichi des personnalisations privées de votre tenant. La Matrice détermine les stations accessibles ; les filtres s’appliquent ensuite aux deux côtés de la comparaison.</p><p>Le réseau de référence peut être votre enseigne ou une enseigne concurrente. Les enseignes comparées sont choisies explicitement. Les projets et fermetures sont exclus par défaut ; les états inconnus restent visibles et signalés.</p><p>Les distances sont calculées à vol d’oiseau sur les positions exploitables dans l’enveloppe tunisienne. Ce contrôle ne remplace pas une vérification terrain et ne prouve pas qu’un point est bien sur une route.</p><p>Le rayon ne limite que les comptes de voisinage. Le concurrent le plus proche est cherché dans l’ensemble du résultat filtré. Une même station voisine peut concerner plusieurs sites ; le total « stations distinctes » la déduplique.</p></article>
          <article className={styles.panel}><h2>Des résultats interprétables</h2><p>Les pourcentages de présence représentent des nombres de stations, jamais des parts de ventes. Aucun seuil de saturation, chiffre d’affaires perdu ou déficit théorique n’est calculé.</p><p>Pour les services, le dénominateur est le nombre de stations dont la présence ou l’absence du service est documentée. Un zéro explicite se distingue d’une donnée inconnue.</p><p>Le calcul routier local, lorsqu’il est disponible, mesure un trajet automobile orienté depuis la station de référence. Il ne mesure pas le trafic en temps réel et n’est pas une zone isochrone.</p><p>Les exports sont recalculés côté serveur avec vos droits actuels et la version exacte du référentiel. Une modification du référentiel impose une actualisation avant export.</p><p>Version : <code>{reference.version.slice(0, 16)}</code> · {reference.scopeLabel}.</p></article>
        </div>}
        {selected.length > 0 && <div className={styles.selection} role="region" aria-label="Sélection du comparateur"><strong>{selected.length} / {MAX_COMPARE_STATIONS} stations sélectionnées</strong><span>La sélection est conservée entre les vues et les filtres.</span><Button size="sm" disabled={selected.length < 2} onClick={() => setCompareOpen(true)}><GitCompareArrows aria-hidden />Comparer</Button><Button size="sm" variant="ghost" onClick={() => { setSelectedIds([]); setCompareOpen(false) }}><X aria-hidden />Vider</Button></div>}
      </>}
    </ModuleTabs>
    <StationDetailDialog presentation="drawer" stationId={detailId} onClose={() => setDetailId(null)} onEdit={station => { setDetailId(null); setEditStation(station) }} onLocate={locate} onCompare={toggle} isStationPinned={s => selectedIds.includes(s.id)} />
    {editStation && <EditStation open station={editStation} brandSlug={own} onClose={() => setEditStation(null)} onSaved={() => { setEditStation(null); setRevision(v => v + 1) }} />}
    <StationCompareDialog open={compareOpen && selected.length >= 2} stations={selected} canExport={can('stations', 'export')} onClose={() => setCompareOpen(false)} onRemove={toggle} onLocate={locate} onOpenDetail={id => { setCompareOpen(false); openDetail(id) }} />
  </section></NetworkFullscreenContext.Provider>
}
function Metric({ label, value, hint }: { label: string; value: string; hint: string }) { return <article><span>{label}</span><strong>{value}</strong><small>{hint}</small></article> }
function StationLabel({ station, onClick }: { station: StationDTO; onClick: () => void }) { return <button className={styles.stationLabel} onClick={onClick}><BrandLogo slug={station.brandSlug} name={station.brandName} decorative /><span>{station.name}<small>{station.brandName}</small></span></button> }
function Empty() { return <p className={styles.empty}>Aucune station ne correspond à ce périmètre. Ajustez les filtres ou les enseignes sélectionnées.</p> }
function ServiceList({ slugs }: { slugs: string[] }) { return <div className={styles.chips}>{slugs.length ? slugs.map(slug => <span key={slug}>{SERVICE_LABELS[slug] ?? slug}</span>) : <small>Aucun écart documenté</small>}</div> }
function Source({ station }: { station: StationDTO }) { return <p className={styles.help}>Source : {station.source?.provider ?? 'Non renseignée'} · livraison {station.source?.deliveryDate ?? 'non datée'}{station.source?.declaredSourceDate ? ` · observation ${station.source.declaredSourceDate}` : ''} · {station.source?.fieldVerified ? 'vérification terrain déclarée' : 'vérification terrain à compléter'}.</p> }
function Coverage({ value, color }: { value: { present: number; known: number; total: number; pct: number | null }; color: string }) { return <div className={styles.coverage}><strong>{value.pct === null ? 'Non renseigné' : `${n(value.pct, 1)} %`}</strong><div className={styles.track}><i style={{ width: `${value.pct ?? 0}%`, background: color }} /></div><small>{value.present} équipées / {value.known} documentées · {value.total - value.known} inconnues</small></div> }
