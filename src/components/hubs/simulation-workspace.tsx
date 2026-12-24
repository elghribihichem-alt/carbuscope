'use client'

import { BandeauDemonstration } from "@/components/demonstration/bandeau-demonstration"
import { useEffect, useRef, useState, type FormEvent } from 'react'
import dynamic from 'next/dynamic'
import { Download, MapPin, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  HUB_SIM_LEVELS, HUB_SIM_LIMIT, HUB_SIM_METHOD, HUB_SIM_RADII, MANUAL_ROAD_DISTANCE_M, hubDistanceLabel, hubPointColor, hubRadiusLabel,
  hubSimulationInput, hubSimulationReason, type HubCoordinates, type HubSimulationInput, type HubSimulationOptions, type HubSimulationResult,
} from '@/lib/hub-simulation'

const SimulationMap = dynamic(() => import('./simulation-map'), { ssr: false, loading: () => <p role="status" className="p-4">Chargement de la carte…</p> })
const endpoint = '/api/hubs/simulation'
const field = 'grid min-w-0 gap-1 text-xs font-medium text-muted-foreground'
const select = 'h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground'
const number = new Intl.NumberFormat('fr-FR')

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: 'no-store' })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Le simulateur est indisponible.')
  return data as T
}

function simulationUrl(input: HubSimulationInput, snapshot?: string) {
  const { placement, ...criteria } = input
  const query = new URLSearchParams(Object.entries(criteria).map(([key, value]) => [key, String(value)]))
  if (placement) query.set('points', JSON.stringify(placement))
  if (snapshot) query.set('snapshot', snapshot)
  return `${endpoint}?${query}`
}

export function HubSimulationWorkspace() {
  const [options, setOptions] = useState<HubSimulationOptions | null>(null)
  const [retry, setRetry] = useState(0)
  const [level, setLevel] = useState<HubSimulationInput['level']>('governorate')
  const [governorate, setGovernorate] = useState('')
  const [territory, setTerritory] = useState('')
  const [radius, setRadius] = useState('1000')
  const [own, setOwn] = useState('1')
  const [rivals, setRivals] = useState('5')
  const [result, setResult] = useState<HubSimulationResult | null>(null)
  const [placementIndex, setPlacementIndex] = useState<number | null>(null)
  const [busy, setBusy] = useState<'simulate' | 'export' | null>(null)
  const [error, setError] = useState('')
  const action = useRef<AbortController | null>(null)
  const mapRegion = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    request<HubSimulationOptions>(endpoint, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setOptions(data)
      if (!data.rivalsAvailable) setRivals('0')
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [retry])
  useEffect(() => () => action.current?.abort(), [])

  const choices = options?.territories[level].filter(area => level !== 'delegation' || area.parent === governorate) ?? []
  const selectedArea = choices.find(area => area.id === territory)
  function change(update: () => void) {
    update()
    setResult(null)
    setError('')
    setPlacementIndex(null)
  }

  async function run(kind: 'simulate' | 'export', input: HubSimulationInput, snapshot?: string) {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    setBusy(kind)
    setError('')
    if (kind === 'simulate' && !input.placement) { setResult(null); setPlacementIndex(null) }
    try {
      const data = await request<HubSimulationResult>(simulationUrl(input, snapshot), controller.signal)
      if (controller.signal.aborted) return
      if (kind === 'simulate') { setResult(data); setPlacementIndex(null) }
      else {
        const { downloadHubSimulationPdf } = await import('@/lib/hub-simulation-pdf')
        if (!controller.signal.aborted) downloadHubSimulationPdf(data)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Simulation impossible.')
    } finally {
      action.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  function simulate(placement?: HubCoordinates[]) {
    const parsed = hubSimulationInput.safeParse({ level, territory, radius: Number(radius), own: own ? Number(own) : NaN, rivals: rivals ? Number(rivals) : NaN, placement })
    if (!parsed.success) { setError('Vérifiez le territoire, le point et les seuils de stations.'); return }
    void run('simulate', parsed.data)
  }

  function movePoint(index: number, point: HubCoordinates) {
    if (busy) return
    const points = result?.points.map(({ lat, lng }) => ({ lat, lng })) ?? []
    points[index] = { lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)) }
    simulate(points)
  }

  function choosePoint(index: number) {
    setError('')
    setPlacementIndex(index)
    mapRegion.current?.scrollIntoView({ block: 'nearest' })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    simulate()
  }

  return <section className="min-w-0 space-y-4 px-3 pb-5 pt-3 md:px-5" aria-labelledby="hub-sim-title">
    <BandeauDemonstration jeux={['parc', 'cites']} />
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="hub-sim-title" className="text-lg font-semibold">Implantation d’un hub de services</h2>
        <p className="text-sm text-muted-foreground">Repérez jusqu’à deux emplacements pour un centre de services de l’enseigne (pneumatiques, vidange, diagnostic) là où l’activité est forte. Les stations proches servent d’indicateur de trafic ; ce n’est pas une simulation de station.</p></div>
      {result?.canExport && <Button variant="outline" disabled={Boolean(busy)} onClick={() => void run('export', result.input, result.snapshot)}><Download aria-hidden />{busy === 'export' ? 'Export en cours…' : 'Exporter le rapport PDF'}</Button>}
    </div>
    {error && !selectedArea && <div role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}{!options && <Button size="sm" variant="outline" className="ml-2" onClick={() => { setError(''); setRetry(value => value + 1) }}>Réessayer</Button>}</div>}
    {!options && !error && <p role="status" className="text-sm text-muted-foreground">Chargement des territoires…</p>}
    {options && <form onSubmit={submit} className="rounded-lg border bg-background p-3">
      <fieldset disabled={Boolean(busy)} className="grid grid-cols-2 items-end gap-3 md:grid-cols-3 xl:flex xl:flex-wrap">
        <legend className="sr-only">Paramètres de simulation</legend>
        <label className={`${field} xl:w-36`}>Niveau territorial<select aria-label="Niveau territorial" className={select} value={level} onChange={event => change(() => { setLevel(event.target.value as typeof level); setTerritory(''); setGovernorate('') })}>
          {Object.entries(HUB_SIM_LEVELS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
        {level === 'delegation' && <label className={`${field} xl:w-44`}>Gouvernorat<select aria-label="Gouvernorat de la délégation" className={select} value={governorate} onChange={event => change(() => { setGovernorate(event.target.value); setTerritory('') })} required>
          <option value="">Choisir…</option>{options.territories.governorate.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
        </select></label>}
        <label className={`${field} xl:w-44`}>{HUB_SIM_LEVELS[level]}<select aria-label="Territoire étudié" className={select} value={territory} disabled={!choices.length} onChange={event => change(() => setTerritory(event.target.value))} required>
          <option value="">Choisir…</option>{choices.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
        </select></label>
        <label className={`${field} xl:w-32`}>Rayon d’action<select aria-label="Rayon d’action" className={select} value={radius} onChange={event => change(() => setRadius(event.target.value))}>
          {HUB_SIM_RADII.map(value => <option value={value} key={value}>{hubRadiusLabel(value)}</option>)}
        </select></label>
        <label className={`${field} xl:w-36`}>Stations de l’enseigne à proximité (min.)<Input type="number" min="0" max="1000" step="1" value={own} onChange={event => change(() => setOwn(event.target.value))} required /></label>
        <label className={`${field} xl:w-36`}>Stations concurrentes à proximité (min.)<Input type="number" min="0" max="1000" step="1" value={rivals} disabled={!options.rivalsAvailable} onChange={event => change(() => setRivals(event.target.value))} required /></label>
        <Button type="submit" disabled={!territory || Boolean(busy)}><Play aria-hidden />{busy === 'simulate' ? 'Calcul en cours…' : 'Lancer la simulation'}</Button>
      </fieldset>
      {!options.rivalsAvailable && <p className="mt-2 text-xs text-muted-foreground">La Matrice limite ce compte aux stations de son enseigne.</p>}
      {level === 'district' && !choices.length && <p className="mt-2 text-xs text-muted-foreground">Aucun district complet dans votre périmètre. Choisissez un gouvernorat ou une délégation.</p>}
    </form>}
    {busy === 'simulate' && <p role="status" className="text-sm text-muted-foreground">Recherche des points et comparaison de leur couverture…</p>}
    {selectedArea && <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {(result?.points.length ?? 0) < 2 && <Button type="button" variant="outline" disabled={Boolean(busy)} aria-pressed={placementIndex === (result?.points.length ?? 0)} onClick={() => choosePoint(result?.points.length ?? 0)}><MapPin aria-hidden />Placer un point sur la carte</Button>}
        {placementIndex !== null && <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => setPlacementIndex(null)}>Annuler le placement</Button>}
        <p className="text-xs text-muted-foreground" role="status">{placementIndex !== null ? 'Zoomez, puis cliquez sur une voie principale ou à moins de ' + MANUAL_ROAD_DISTANCE_M + ' m de celle-ci.' : result?.points.length ? 'Faites glisser un marqueur pour recalculer sa couverture.' : 'Choisissez un point sur la carte ou lancez la recherche automatique.'}</p>
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
      <div ref={mapRegion} className="h-[360px] overflow-hidden rounded-lg border md:h-[490px]" role="region" aria-label="Carte des implantations simulées">
        <SimulationMap result={result} territoryBounds={selectedArea.bounds} placing={placementIndex !== null} placementIndex={placementIndex} busy={Boolean(busy)}
          onPlace={point => { if (placementIndex !== null) movePoint(placementIndex, point) }} onMove={movePoint} />
      </div>
      {Boolean(result?.points.length) && <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {result?.points.map((_, index) => <span key={index}><i aria-hidden className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ backgroundColor: hubPointColor(index, !result.input.placement && !result.eligible) }} />{result.input.placement || result.eligible ? 'Point ' + (index + 1) : 'Zone approchante'}</span>)}
        <span><i className="mr-1 inline-block h-0.5 w-5 align-middle bg-[#006b59]" />Stations du réseau</span>{result?.rivalsAvailable && <span><i className="mr-1 inline-block w-5 border-t-2 border-dashed border-[#a94a23] align-middle" />Stations rivales</span>}<span>Cercles de {hubRadiusLabel(Number(radius))} à vol d’oiseau</span></p>}
    </div>}
    {result && <SimulationResults result={result} disabled={Boolean(busy)} onSelectPosition={choosePoint} />}
  </section>
}

function SimulationResults({ result, disabled, onSelectPosition }: { result: HubSimulationResult; disabled: boolean; onSelectPosition: (index: number) => void }) {
  const count = result.points.length
  return <div className="space-y-4" aria-label="Résultats de la simulation">
    <div className="rounded-lg border bg-background p-4" role="status">
      <h3 className="font-semibold">{result.territoryName} · {result.input.placement ? `${count} point(s) placé(s) sur la carte` : result.eligible ? `${count} implantation${count === 1 ? '' : 's'} à prospecter` : 'Aucun point ne satisfait les seuils'}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{result.input.placement ? 'Recalcul par station depuis les points choisis' : `${number.format(result.testedPoints)} positions routières évaluées · Pas de grille initial de ${number.format(result.gridStepM)} m`} · {result.scopeLabel}</p>
      {count > 0 && <p className="text-sm">{result.input.placement || result.eligible ? 'Couverture unique' : 'Zone approchante'} · {result.uniqueOwn} du réseau{result.rivalsAvailable ? ` · ${result.uniqueRivals} rivale(s)` : ' · Rivales hors périmètre'}</p>}
      {!result.input.placement && result.eligible && count === 1 && <p className="mt-1 text-xs text-muted-foreground">Aucun second point admissible n’ajoute de station à la couverture.</p>}
      {!count && <p className="mt-1 text-xs text-muted-foreground">Aucun point routier exploitable avec les données et le rayon choisis. Vous pouvez placer un point sur la carte.</p>}
      {result.restricted && <p className="mt-1 text-xs text-muted-foreground">Les mesures portent sur les stations autorisées par la Matrice.</p>}
    </div>
    {count > 0 && <>
      <div className="grid gap-3 lg:grid-cols-2">
        {result.points.map((point, index) => <article className="min-w-0 rounded-lg border bg-background p-4" key={index}>
          <h3 className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4" style={{ color: hubPointColor(index, !result.input.placement && !result.eligible) }} aria-hidden />{result.input.placement || result.eligible ? `Hub ${index + 1} · À prospecter` : 'Zone approchante'}</h3>
          <p className="mt-1 text-sm font-medium">{point.road.name} · {point.road.classification}</p>
          <p className="text-xs text-muted-foreground">Fond routier du {point.road.sourceDate}{result.input.placement && point.road.distanceM > 0 && ` · Point aligné de ${point.road.distanceM} m sur l’axe`}</p>
          <p className="mt-1 text-sm">{[point.governorate, point.delegation].filter(Boolean).join(' · ')} · {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</p>
          <p className="mt-2 text-sm font-medium">{point.own} du réseau{result.rivalsAvailable ? ` · ${point.rivals} rivale(s) · ${point.rivalBrands} enseigne(s) rivale(s)` : ''}</p>
          <p className="mt-1 text-xs text-muted-foreground">{hubSimulationReason(point, result, index)}</p>
          <Button type="button" className="mt-2" size="sm" variant="outline" disabled={disabled} onClick={() => onSelectPosition(index)}>Replacer le point sur la carte</Button>
          <details className="mt-3 rounded-md border p-2"><summary className="cursor-pointer text-sm font-medium">Stations et distances ({point.links.length})</summary>
            <ul className="mt-2 max-h-72 divide-y overflow-y-auto text-sm">
              {point.links.map(station => <li className="flex flex-wrap justify-between gap-x-3 py-2" key={station.id}>
                <span>{station.name} <small className="text-muted-foreground">· {station.brand} · {station.code}{[station.governorate, station.delegation].filter(Boolean).length > 0 && ` · ${[station.governorate, station.delegation].filter(Boolean).join(' / ')}`}{station.status === 'UNKNOWN' && ' · Statut à confirmer'}</small></span><span>{hubDistanceLabel(station.distanceM)}</span>
              </li>)}
            </ul>
          </details>
        </article>)}
      </div>
    </>}
    <details className="rounded-lg border bg-background p-4" open>
      <summary className="cursor-pointer text-sm font-semibold">Parc automobile et sources</summary>
      <ul className="mt-2 space-y-1 text-sm">{result.fleet.map(row => <li key={row.governorate}><strong>{row.governorate}</strong> · {row.vehicles === null ? 'Parc non renseigné' : `${number.format(row.vehicles)} véhicules${row.estimated ? ' (estimation)' : ''}`}<span className="text-xs text-muted-foreground"> · {row.source}{row.updatedOn && ` · Modifié le ${row.updatedOn}`}</span></li>)}</ul>
      <p className="mt-2 text-xs text-muted-foreground">Limites administratives · {result.dataset.source} · {result.dataset.receivedOn}. Réseau accessible · {result.excluded.status} station(s) de statut exclu, {result.excluded.position} position(s) manquante(s) ou inutilisable(s), {result.excluded.positionQuality} position(s) approximative(s) ou partagée(s) écartée(s). Les stations au statut à confirmer figurent dans le détail.</p>
      <p className="mt-1 text-xs text-muted-foreground">{HUB_SIM_METHOD} · {HUB_SIM_LIMIT}</p>
    </details>
  </div>
}
