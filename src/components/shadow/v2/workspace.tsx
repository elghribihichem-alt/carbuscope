'use client'

import { useEffect, useMemo, useState } from 'react'
import { BarChart3, Map, MapPin, TriangleAlert, ClipboardList, Plus, RefreshCw, ChevronDown, ChevronRight, Check, Send, History, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { ModuleTabs } from '@/components/shell/module-tabs'
import { downloadShadowRegisterPdf } from '@/lib/shadow-v2/report-pdf'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SHADOW_TYPES, STATUS_LABELS, ACTIVITY_LABELS, PRODUCT_LABELS, type ShadowWorkspace, type ShadowSite, type ShadowObservation, type ShadowEvent, type ObservationAction } from '@/lib/shadow-v2/contracts'
import { ShadowSiteForm, ShadowObservationForm, shadowRequest } from './forms'
import { ShadowMapWorkspace } from './map-workspace'
import { ShadowPublicationRequest } from './publication-request'
import { ShadowPointsReportView } from './points-report-view'
import { DEFAULT_SHADOW_MAP, type ShadowMapSettings, type ShadowMapViewport } from '@/lib/shadow-v2/map-presentation'
import { DEFAULT_SHADOW_SORT, SHADOW_SORT_FIELDS, sortShadowSites, type ShadowSortCriterion, type ShadowSortField } from '@/lib/shadow-v2/register-sort'
import { ShadowRegisterSorting, ShadowSortableHeading } from './register-sorting'
import { shadowObservationMatches } from '@/lib/shadow-v2/proximity'

const tabs = [{ id: 'overview', label: 'Vue d’ensemble', icon: BarChart3 }, { id: 'cartography', label: 'Carte', icon: Map }, { id: 'recensement', label: 'Recensement', icon: ClipboardList }, { id: 'reports', label: 'Rapport', icon: FileText }]
const confidenceLabels = { LOW: 'Faible', MEDIUM: 'Modérée', HIGH: 'Élevée' }
const sourceLabels = { FIELD: 'Passage terrain', DOCUMENT: 'Document', INTERVIEW: 'Entretien' }
const date = (value: string) => new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const normal = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
const fieldClass = 'h-9 rounded-md border bg-background px-2 text-sm'

function Status({ observation }: { observation?: ShadowObservation }) {
  return <span
    className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${observation?.status === 'VALIDATED' ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300' : observation?.status === 'REJECTED' ? 'bg-red-500/10 text-red-700 dark:text-red-300' : 'bg-muted text-muted-foreground'}`}>
    {observation ? STATUS_LABELS[observation.status] : 'À documenter'}
  </span>
}

function ObservationCard({ observation, permissions, actorId, onEdit, onAction }: { observation: ShadowObservation; permissions: ShadowWorkspace['permissions']; actorId: string; onEdit: () => void; onAction: (action: ObservationAction['action']) => void }) {
  const own = observation.authorId === actorId
  return <article className="space-y-3 rounded-lg border bg-background p-4">

    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Status observation={observation} />
        <strong className="text-sm">
          {date(observation.values.observedAt)}
        </strong>
      </div>
      <span className="text-xs text-muted-foreground">
        {ACTIVITY_LABELS[observation.values.activity]}
      </span>
    </div>

    <p className="text-xs"><strong>
      {sourceLabels[observation.values.sourceKind]}
    </strong> · {observation.values.sourceReference}</p>

    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      <span>Auteur · {observation.authorName}</span>
      <span>Réception · {date(observation.receivedAt)}</span>
      <span>Confiance · {confidenceLabels[observation.values.confidence]}</span>
    </div>

    {observation.values.products.map(product => <div key={product.product} className="flex flex-wrap gap-x-5 gap-y-1 rounded-md bg-muted/40 px-3 py-2 text-xs">
      <strong>
        {PRODUCT_LABELS[product.product]}
      </strong>
      <span>Prix · {product.priceMillimes === null ? 'Non renseigné' : `${product.priceMillimes.toLocaleString('fr-FR')} millimes/L`}</span>
      <span>Volume · {product.volumeMin === null ? 'Non renseigné' : `${product.volumeMin.toLocaleString('fr-FR')} à ${product.volumeMax?.toLocaleString('fr-FR')} L/j`}</span>
      {product.method !== 'UNKNOWN' && <span>
        {product.method === 'OBSERVED' ? 'Volume observé' : 'Volume estimé'}
      </span>}
    </div>)}

    {observation.values.notes && <p className="text-sm">
      {observation.values.notes}
    </p>}

    {observation.validatedAt && <p className="text-xs text-teal-700 dark:text-teal-300">Validation · {date(observation.validatedAt)}</p>}

    <div className="flex flex-wrap gap-2">

      {own && permissions.update && ['DRAFT', 'CHANGES_REQUESTED'].includes(observation.status) && <>
        <Button size="sm" variant="outline" onClick={onEdit}>Compléter</Button>
        <Button size="sm" onClick={() => onAction('SUBMIT')}><Send className="h-3.5 w-3.5" />Soumettre</Button>
      </>}

      {!own && permissions.manage && ['SUBMITTED', 'VERIFIED'].includes(observation.status) && <>
        <Button size="sm" onClick={() => onAction(observation.status === 'SUBMITTED' ? 'VERIFY' : 'VALIDATE')}>
          <Check className="h-3.5 w-3.5" />
          {observation.status === 'SUBMITTED' ? 'Marquer vérifiée' : 'Valider'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAction('RETURN')}>Demander un complément</Button>
        <Button size="sm" variant="ghost" onClick={() => onAction('REJECT')}>Rejeter</Button>
      </>}

      {own && ['SUBMITTED', 'VERIFIED'].includes(observation.status) && <span className="text-xs text-muted-foreground">Contrôle attendu par une autre personne habilitée.</span>}

    </div>

  </article>
}

function SiteHistory({ siteId, url, revision }: { siteId: string; url: string; revision: number }) {
  const [opened, setOpened] = useState(false)
  const [loaded, setLoaded] = useState<{ key: string; events: ShadowEvent[] } | null>(null)
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)
  const key = `${siteId}:${revision}`
  useEffect(() => {
    if (!opened) return
    const controller = new AbortController()
    fetch(url, { signal: controller.signal }).then(async response => { if (!response.ok) throw Error('Historique indisponible.'); return response.json() as Promise<{ events: ShadowEvent[] }> })
      .then(data => { if (!controller.signal.aborted) setLoaded({ key, events: data.events }) })
      .catch(error => { if (!controller.signal.aborted) setFailed({ key, message: error instanceof Error ? error.message : 'Historique indisponible.' }) })
    return () => controller.abort()
  }, [opened, key, url])
  const events = loaded?.key === key ? loaded.events : null
  const error = failed?.key === key ? failed.message : null
  const actions: Record<string, string> = { SITE_CREATED: 'Point recensé', SITE_UPDATED: 'Fiche personnalisée', OBSERVATION_CREATED: 'Brouillon créé', OBSERVATION_UPDATED: 'Brouillon complété', SUBMIT: 'Observation soumise', VERIFY: 'Observation vérifiée', VALIDATE: 'Observation validée', RETURN: 'Complément demandé', REJECT: 'Observation rejetée' }
  return <details className="rounded-lg border bg-background p-3" onToggle={event => setOpened(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-medium"><History className="mr-2 inline h-4 w-4" />Historique des décisions</summary>
    {opened && <div className="mt-3 space-y-3">
      {error ? <p role="alert" className="text-sm text-destructive">
        {error}
      </p> : events ? events.map(event => <div key={event.id} className="border-l-2 border-teal-600/30 pl-3 text-xs">
        <strong>
          {actions[event.action] ?? event.action}
        </strong>
        <p className="mt-1 text-muted-foreground">{event.actorName} · {date(event.createdAt)}</p>
        {event.reason && <p className="mt-1">
          {event.reason}
        </p>}
      </div>) : <p role="status" className="text-xs text-muted-foreground">Chargement…</p>}
    </div>}
  </details>
}

export function ShadowObservationWorkspace() {
  const session = useAppStore(state => state.session)
  const brandSlug = useAppStore(state => state.brandSlug)
  const nav = useAppStore(state => state.nav)
  const setNav = useAppStore(state => state.setNav)
  const section = tabs.some(tab => tab.id === nav.shadow) ? nav.shadow : 'overview'
  const [revision, setRevision] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; data: ShadowWorkspace } | null>(null)
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('ALL')
  const [governorate, setGovernorate] = useState('ALL')
  const [status, setStatus] = useState('ALL')
  const [activity, setActivity] = useState('ALL')
  const [observedFrom, setObservedFrom] = useState('')
  const [observedTo, setObservedTo] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [sorting, setSorting] = useState<ShadowSortCriterion[]>(DEFAULT_SHADOW_SORT)
  const [mapSettings, setMapSettings] = useState<ShadowMapSettings>(DEFAULT_SHADOW_MAP)
  const [mapViewport, setMapViewport] = useState<ShadowMapViewport | null>(null)
  const [createSite, setCreateSite] = useState(false)
  const [editSite, setEditSite] = useState<ShadowSite | null>(null)
  const [form, setForm] = useState<{ site: ShadowSite; observation?: ShadowObservation } | null>(null)
  const [decision, setDecision] = useState<{ observation: ShadowObservation; action: ObservationAction['action'] } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [decisionError, setDecisionError] = useState('')
  const lens = session?.role === 'SUPER_ADMIN' ? `?brand=${encodeURIComponent(brandSlug)}` : ''
  const url = (path: string) => `/api/shadow/v2${path}${lens}`
  const key = `${session?.id}:${session?.tenantId}:${session?.matrix?.revision}:${lens}:${revision}`
  const workspaceUrl = `/api/shadow/v2/workspace${lens}`
  useEffect(() => {
    if (!session) return
    const controller = new AbortController()
    fetch(workspaceUrl, { signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw Error(data.error ?? 'Chargement impossible.'); return data as ShadowWorkspace })
      .then(data => { if (!controller.signal.aborted) setLoaded({ key, data }) })
      .catch(error => { if (!controller.signal.aborted) setFailed({ key, message: error instanceof Error ? error.message : 'Chargement impossible.' }) })
    return () => controller.abort()
  }, [key, workspaceUrl, session?.id])
  const data = loaded?.key === key ? loaded.data : null
  const error = failed?.key === key ? failed.message : null
  const refresh = () => setRevision(value => value + 1)
  const observationsBySite = useMemo(() => {
    const result = new globalThis.Map<string, ShadowObservation[]>()
    for (const observation of data?.observations ?? []) { const rows = result.get(observation.siteId) ?? []; rows.push(observation); result.set(observation.siteId, rows) }
    for (const rows of result.values()) rows.sort((a, b) => b.values.observedAt.localeCompare(a.values.observedAt) || b.receivedAt.localeCompare(a.receivedAt))
    return result
  }, [data])
  const latestBySite = useMemo(() => new globalThis.Map(Array.from(observationsBySite, ([id, rows]) => [id, rows[0]])), [observationsBySite])
  const filtered = useMemo(() => {
    const query = normal(search.trim())
    const observationFiltered = status !== 'ALL' || activity !== 'ALL' || Boolean(observedFrom || observedTo)
    return (data?.sites ?? []).filter(site => (type === 'ALL' || site.type === type)
      && (governorate === 'ALL' || site.location.governorates.some(area => area.code === governorate))
      && (!observationFiltered || observationsBySite.get(site.id)?.some(observation => shadowObservationMatches(observation, status, activity, observedFrom, observedTo)))
      && (!query || normal([site.code, site.label, site.address, ...site.location.governorates.map(area => area.name), ...site.location.delegations.map(area => area.name)].join(' ')).includes(query)))
  }, [data, search, type, governorate, status, activity, observedFrom, observedTo, observationsBySite])
  const observationFilterNote = status !== 'ALL' || activity !== 'ALL' || observedFrom || observedTo
    ? 'Points ayant au moins un relevé correspondant à tous les critères. La fiche présente le relevé le plus récent.' : ''
  const sorted = useMemo(() => sortShadowSites(filtered, observationsBySite, sorting), [filtered, observationsBySite, sorting])
  const governorates = useMemo(() => Array.from(new globalThis.Map((data?.sites ?? []).flatMap(site => site.location.governorates.map(area => [area.code, area.name] as const))).entries()).sort((a, b) => a[1].localeCompare(b[1], 'fr')), [data])
  const validated = useMemo(() => Array.from(new Set((data?.observations ?? []).filter(observation => observation.status === 'VALIDATED').map(observation => observation.siteId))), [data])
  function openDecision(observation: ShadowObservation, action: ObservationAction['action']) { setDecision({ observation, action }); setReason(''); setDecisionError('') }
  async function act() {
    if (!decision || busy) return
    setBusy(true)
    setDecisionError('')
    try { await shadowRequest(url(`/observations/${decision.observation.id}/actions`), 'POST', { version: decision.observation.version, action: decision.action, reason }); setDecision(null); refresh(); toast.success('Décision enregistrée dans l’historique.') }
    catch (error) { setDecisionError(error instanceof Error ? error.message : 'Action impossible.') }
    finally { setBusy(false) }
  }

  async function exportRegister() { setExporting(true); try { await downloadShadowRegisterPdf(brandSlug) } catch (error) { toast.error(error instanceof Error ? error.message : 'Export impossible.') } finally { setExporting(false) } }
  function resetFilters() { setSearch(''); setType('ALL'); setGovernorate('ALL'); setStatus('ALL'); setActivity('ALL'); setObservedFrom(''); setObservedTo('') }
  function sortColumn(field: ShadowSortField, append: boolean) {
    setSorting(criteria => {
      const previous = criteria.find(criterion => criterion.field === field)
      const direction = previous ? previous.direction === 'asc' ? 'desc' : 'asc' : field === 'observedAt' ? 'desc' : 'asc'
      const next: ShadowSortCriterion = { field, direction }
      if (!append) return [next]
      return previous ? criteria.map(criterion => criterion.field === field ? next : criterion) : [...criteria, next]
    })
  }
  function locateSite(site: ShadowSite) {
    setSelected(site.id)
    setMapViewport({ center: [site.lat, site.lng], zoom: Math.max(mapViewport?.zoom ?? 12, 12) })
    setNav('shadow', 'cartography')
  }
  const filterControls = <div className="flex flex-wrap gap-2" role="group" aria-label="Filtres du recensement">
    <Input
      aria-label="Rechercher un point"
      className="min-w-48 flex-1"
      value={search}
      onChange={event => setSearch(event.target.value)}
      placeholder="Point, code, adresse, territoire…" />
    <select
      aria-label="Typologie du point"
      className={fieldClass}
      value={type}
      onChange={event => setType(event.target.value)}>
      <option value="ALL">Toutes les typologies</option>
      {SHADOW_TYPES.map(([id, label]) => <option key={id} value={id}>
        {label}
      </option>)}
    </select>
    <select
      aria-label="Gouvernorat du point"
      className={fieldClass}
      value={governorate}
      onChange={event => setGovernorate(event.target.value)}>
      <option value="ALL">Tous les gouvernorats</option>
      {governorates.map(([code, name]) => <option key={code} value={code}>
        {name}
      </option>)}
    </select>
    <select
      aria-label="Statut d’une observation"
      className={fieldClass}
      value={status}
      onChange={event => setStatus(event.target.value)}>
      <option value="ALL">Tous les états de relevé</option>
      {Object.entries(STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>
        {label}
      </option>)}
    </select>
    <select aria-label="Activité relevée" className={fieldClass} value={activity} onChange={event => setActivity(event.target.value)}>
      <option value="ALL">Toutes les activités relevées</option>
      {Object.entries(ACTIVITY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
    <label className="grid gap-1 text-xs text-muted-foreground">Relevé depuis le<Input type="date" aria-label="Début de période des relevés" className="h-9" value={observedFrom} max={observedTo || undefined} onChange={event => setObservedFrom(event.target.value)} /></label>
    <label className="grid gap-1 text-xs text-muted-foreground">Relevé jusqu’au<Input type="date" aria-label="Fin de période des relevés" className="h-9" value={observedTo} min={observedFrom || undefined} onChange={event => setObservedTo(event.target.value)} /></label>
    <Button variant="ghost" onClick={resetFilters}>Réinitialiser</Button>
  </div>
  return <div className={section === 'cartography' ? 'bb-shadow-map-page min-w-0 px-4 pt-4 md:px-6 md:pt-6' : 'min-w-0 space-y-4 p-4 md:p-6'}>

    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Shadow Market<span className="px-2 text-orange-500">·</span><span className="text-base font-normal text-muted-foreground">Terrain & observations</span></h1>
        <p className="mt-1 text-xs text-muted-foreground">{data?.tenantName ?? session?.brandName ?? 'Espace enseigne'} · Recensement, sources et validation</p>
      </div>
      <div className="flex gap-2">
        {section !== 'reports' && data?.permissions.export && <Button variant="outline" size="sm" disabled={exporting} onClick={() => void exportRegister()}>
          {exporting ? 'Export…' : 'Exporter le recensement'}
        </Button>}
        <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="h-4 w-4" />Actualiser</Button>
        {data?.permissions.create && <Button size="sm" onClick={() => setCreateSite(true)}><Plus className="h-4 w-4" />Recenser un point</Button>}
      </div>
    </div>

    <ModuleTabs value={section} onChange={id => setNav('shadow', id)} items={tabs} label="Vues de Shadow Market">

      {error ? <div role="alert" className="rounded-lg border p-5 text-sm">
        {error}
        <Button variant="outline" size="sm" className="ml-3" onClick={refresh}>Réessayer</Button>
      </div> : !data ? <p role="status" className="p-8 text-sm text-muted-foreground">Chargement du recensement…</p> : <>

        {section === 'overview' ? <div className="space-y-5">

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[['Points recensés', data.sites.length], ['À vérifier', data.observations.filter(observation => observation.status === 'SUBMITTED').length], ['À valider', data.observations.filter(observation => observation.status === 'VERIFIED').length], ['Observations validées', data.observations.filter(observation => observation.status === 'VALIDATED').length]].map(([label, value]) => <div key={label} className="rounded-xl border bg-background p-4">
              <p className="text-xs text-muted-foreground">
                {label}
              </p>
              <strong className="mt-2 block text-3xl font-semibold tabular-nums text-[#123b53] dark:text-teal-200">
                {Number(value).toLocaleString('fr-FR')}
              </strong>
            </div>)}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="space-y-3 rounded-xl border p-5">
              <h2 className="font-semibold">Couverture du recensement</h2>
              <p className="text-sm"><strong>
                {validated.length}
              </strong> points avec au moins une observation validée sur <strong>
                  {data.sites.length}
                </strong> points recensés.</p>
              <p className="text-xs text-muted-foreground">Le recensement décrit les points documentés par votre enseigne et les références communes publiées.</p>
              <Button variant="outline" size="sm" onClick={() => setNav('shadow', 'cartography')}>Explorer le territoire</Button>
            </section>
            <section className="space-y-3 rounded-xl border p-5">
              <h2 className="font-semibold">Qualité des observations</h2>
              <p className="text-sm">{data.sites.filter(site => site.location.status === 'REVIEW').length} rattachements administratifs à examiner.</p>
              <p className="text-sm">{data.observations.filter(observation => !observation.values.products.length || observation.values.products.every(product => product.volumeMin === null)).length} observations au volume non renseigné.</p>
              <Button variant="outline" size="sm" onClick={() => setNav('shadow', 'recensement')}>Consulter les relevés</Button>
            </section>
          </div>

          {data.sites.length === 0 && <div className="rounded-xl border border-dashed p-6">
            <h2 className="font-semibold">Commencer le recensement documenté</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Ajoutez un premier point, puis un relevé daté avec sa source. Les observations suivront le circuit de vérification et de validation de votre enseigne.</p>
            {data.permissions.create && <Button className="mt-4" onClick={() => setCreateSite(true)}><Plus className="h-4 w-4" />Recenser un point</Button>}
          </div>}

        </div> : section === 'reports' ? <ShadowPointsReportView workspace={data} governorates={governorates} lens={lens} /> : <div className={section === 'cartography' ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'space-y-3'}>

          {section !== 'cartography' && <>
            {filterControls}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs text-muted-foreground">{filtered.length} points dans le résultat{observationFilterNote && <> · {observationFilterNote}</>}</p>
              <ShadowRegisterSorting criteria={sorting} onChange={setSorting} />
            </div>
            <p className="text-xs text-muted-foreground" aria-label="Tri actif">Tri · {sorting.length ? sorting.map((criterion, index) => `${index + 1}. ${SHADOW_SORT_FIELDS.find(([field]) => field === criterion.field)?.[1]} ${criterion.direction === 'asc' ? '↑' : '↓'}`).join(' → ') : 'Référence ↑'}</p>
          </>}

          {section === 'cartography' ? <ShadowMapWorkspace
            revision={revision}
            sites={filtered}
            total={data.sites.length}
            latest={latestBySite}
            selected={data.sites.find(site => site.id === selected) ?? null}
            filters={filterControls}
            filterNote={observationFilterNote}
            settings={mapSettings}
            onSettings={setMapSettings}
            viewport={mapViewport}
            onViewport={setMapViewport}
            onSelect={setSelected}
            onOpen={id => {
              setSelected(id)
              // Retain filters unless they would hide the explicitly requested point.
              if (!filtered.some(site => site.id === id)) resetFilters()
              setNav('shadow', 'recensement')
            }} /> : <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <caption className="sr-only">Points recensés. Dépliez un point pour consulter sa fiche et ses observations.</caption>
              <thead className="bg-[#123B53] text-white">
                <tr>
                  <ShadowSortableHeading field="label" label="Point" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="type" label="Typologie" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="governorate" label="Territoire" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="observedAt" label="Dernière observation" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="confidence" label="Source / Confiance" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="status" label="État du relevé" criteria={sorting} onSort={sortColumn} />
                  <ShadowSortableHeading field="observations" label="Relevés" criteria={sorting} onSort={sortColumn} />
                  <th scope="col" className="px-3 py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>

                {sorted.map((site, index) => {
                  const observations = observationsBySite.get(site.id) ?? []
                  return <SiteRows
                    key={site.id}
                    site={site}
                    index={index}
                    expanded={selected === site.id}
                    latest={observations[0]}
                    observations={observations}
                    permissions={data.permissions}
                    actorId={session?.id ?? ''}
                    historyUrl={url(`/sites/${site.id}/history`)}
                    revision={revision}
                    onToggle={() => setSelected(selected === site.id ? null : site.id)}
                    onLocate={() => locateSite(site)}
                    onNew={() => setForm({ site })}
                    onEditSite={() => setEditSite(site)}
                    onEdit={observation => setForm({ site, observation })}
                    onAction={openDecision}
                    publicationByObservation={data.publicationByObservation}
                    canPropose={session?.role !== 'SUPER_ADMIN' && data.permissions.manage && !site.shared}
                    onProposed={refresh} />
                })}

                {filtered.length === 0 && <tr>
                  <td colSpan={8} className="p-10 text-center text-muted-foreground">Aucun point ne correspond aux filtres.</td>
                </tr>}

              </tbody>
            </table>
          </div>}

        </div>}

      </>}

    </ModuleTabs>

    {createSite && <ShadowSiteForm
      url={url('/sites')}
      onClose={() => setCreateSite(false)}
      onSaved={site => { setCreateSite(false); setSelected(site.id); setNav('shadow', 'recensement'); resetFilters(); refresh(); setForm({ site }) }} />}

    {editSite && <ShadowSiteForm
      site={editSite}
      url={url(`/sites/${editSite.id}`)}
      onClose={() => setEditSite(null)}
      onSaved={() => { setEditSite(null); refresh() }} />}

    {form && <ShadowObservationForm
      key={form.observation?.id ?? form.site.id}
      site={form.site}
      observation={form.observation}
      url={url}
      canSubmit={data?.permissions.update ?? false}
      onClose={() => setForm(null)}
      onSaved={refresh} />}

    {decision && <Dialog open onOpenChange={open => { if (!open && !busy) setDecision(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {decision.action === 'SUBMIT' ? 'Soumettre l’observation' : decision.action === 'VERIFY' ? 'Confirmer la vérification' : decision.action === 'VALIDATE' ? 'Valider l’observation' : decision.action === 'RETURN' ? 'Demander un complément' : 'Rejeter l’observation'}
          </DialogTitle>
          <DialogDescription>Relevé du {date(decision.observation.values.observedAt)} · {decision.observation.authorName}</DialogDescription>
        </DialogHeader>
        <label className="space-y-2 text-sm">Motif {['RETURN', 'REJECT'].includes(decision.action) ? 'obligatoire' : 'facultatif'}<textarea
          aria-label="Motif de la décision"
          className="min-h-24 w-full rounded-md border bg-background p-2"
          value={reason}
          maxLength={300}
          onChange={event => setReason(event.target.value)} /></label>
        {decisionError && <p role="alert" className="text-sm text-destructive">
          {decisionError}
        </p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setDecision(null)}>Annuler</Button>
          <Button disabled={busy} onClick={() => void act()}>
            {busy ? 'Enregistrement…' : 'Confirmer'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>}

  </div>
}

function SiteRows({ site, index, expanded, latest, observations, permissions, actorId, historyUrl, revision, onToggle, onLocate, onNew, onEditSite, onEdit, onAction, publicationByObservation, canPropose, onProposed }: {
  site: ShadowSite; index: number; expanded: boolean; latest?: ShadowObservation; observations: ShadowObservation[]; permissions: ShadowWorkspace['permissions']; actorId: string; historyUrl: string; revision: number
  publicationByObservation?: ShadowWorkspace["publicationByObservation"]; canPropose: boolean; onProposed: () => void
  onToggle: () => void; onLocate: () => void; onNew: () => void; onEditSite: () => void; onEdit: (observation: ShadowObservation) => void; onAction: (observation: ShadowObservation, action: ObservationAction['action']) => void
}) {
  return <>
    <tr className={`border-b transition-colors hover:bg-muted/40 ${expanded ? 'bg-teal-500/10' : index % 2 ? 'bg-muted/25' : ''}`}>
      <td className="px-3 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Replier' : 'Développer'} la fiche de ${site.label}`}
          aria-controls={`shadow-site-${site.id}`}
          className="flex items-center gap-2 text-left">
          {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
          <span>
            <strong className="block font-medium">
              {site.label}
            </strong>
            <small className="text-muted-foreground">{site.code} · {site.shared ? 'Référence commune' : 'Point privé'}</small>
          </span>
        </button>
      </td>
      <td className="px-3 py-2.5 text-xs">
        {SHADOW_TYPES.find(([id]) => id === site.type)?.[1] ?? site.type}
      </td>
      <td className="px-3 py-2.5 text-xs">
        {site.location.governorates.map(area => area.name).join(' / ') || 'À examiner'}
        <small className="mt-1 block text-muted-foreground">
          {site.location.delegations.map(area => area.name).join(' / ')}
        </small>
        {site.location.status === 'REVIEW' && <span className="mt-1 flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300"><TriangleAlert className="h-3 w-3" />Rattachement à examiner</span>}
      </td>
      <td className="px-3 py-2.5 text-xs">
        {latest ? date(latest.values.observedAt) : 'À documenter'}
      </td>
      <td className="px-3 py-2.5 text-xs">
        {latest ? <><span>{sourceLabels[latest.values.sourceKind]}</span><small className="mt-1 block text-muted-foreground">Confiance {confidenceLabels[latest.values.confidence].toLocaleLowerCase('fr')}</small></> : <span className="text-muted-foreground">Non renseignée</span>}
      </td>
      <td className="px-3 py-2.5">
        <Status observation={latest} />
      </td>
      <td className="px-3 py-2.5 text-xs tabular-nums">{observations.length}</td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={onLocate} title="Voir sur la carte" aria-label={`Voir ${site.label} sur la carte`}><MapPin className="h-4 w-4" /></Button>
          {permissions.create && <Button size="sm" variant="outline" onClick={onNew}><Plus className="h-3.5 w-3.5" />Relevé</Button>}
        </div>
      </td>
    </tr>

    {expanded && <tr>
      <td colSpan={8} className="border-b bg-muted/20 p-4">
        <div id={`shadow-site-${site.id}`} role="region" aria-label={`Fiche du point ${site.label}`} className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
          <div className="space-y-3">
            <h2 className="font-semibold">Observations successives · {observations.length}</h2>
            {observations.map(observation => <div key={observation.id} className="space-y-2">
              <ObservationCard
                observation={observation}
                permissions={permissions}
                actorId={actorId}
                onEdit={() => onEdit(observation)}
                onAction={action => onAction(observation, action)} />
              <ShadowPublicationRequest observation={observation} publication={publicationByObservation?.[observation.id]}
                canPropose={canPropose} onProposed={onProposed} />
            </div>)}
            {observations.length === 0 && <p className="text-sm text-muted-foreground">Ajoutez un premier relevé daté pour documenter ce point.</p>}
          </div>
          <aside className="space-y-4">
            <section className="space-y-2 rounded-lg border bg-background p-4">
              <h3 className="text-sm font-semibold">Fiche du point · {site.code}</h3>
              <dl className="space-y-3 text-xs">
                <div><dt className="text-muted-foreground">Typologie</dt><dd className="mt-1">{SHADOW_TYPES.find(([id]) => id === site.type)?.[1]}</dd></div>
                <div><dt className="text-muted-foreground">Gouvernorat / Délégation</dt><dd className="mt-1">{[...site.location.governorates, ...site.location.delegations].map(area => area.name).join(' · ') || 'À examiner'}</dd></div>
                <div><dt className="text-muted-foreground">Adresse</dt><dd className="mt-1">{site.address || 'Adresse à compléter'}</dd></div>
                <div><dt className="text-muted-foreground">Coordonnées GPS</dt><dd className="mt-1 tabular-nums">{site.lat.toFixed(6)} · {site.lng.toFixed(6)}</dd></div>
                {site.location.positionAccuracyM !== null && <div><dt className="text-muted-foreground">Précision déclarée du GPS</dt><dd className="mt-1">{site.location.positionAccuracyM.toLocaleString('fr-FR')} m{site.location.positionCapturedAt && ` · ${date(site.location.positionCapturedAt)}`}</dd></div>}
              </dl>
              <p className="text-xs">
                {site.location.status === 'REVIEW' ? 'Rattachement à examiner près des limites administratives.' : 'Rattachement calculé sur les limites administratives fournies.'}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={onLocate}><MapPin className="h-3.5 w-3.5" />Voir sur la carte</Button>
                {permissions.update && <Button size="sm" variant="outline" onClick={onEditSite}>Modifier la fiche</Button>}
              </div>
            </section>
            <SiteHistory siteId={site.id} url={historyUrl} revision={revision} />
          </aside>
        </div>
      </td>
    </tr>}

  </>
}
