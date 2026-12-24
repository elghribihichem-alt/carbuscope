'use client'

import { useState, type FormEvent } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DIRECTIONS, LEVELS, MEASURE_TYPES, ROAD_CLASSES, ZONE_TYPES, trafficEntry,
  type TrafficEntry, type TrafficPoint, type TrafficWorkspace } from '@/lib/road-traffic'
import type { Drawing } from './traffic-map'
import { useNomLieu } from '@/components/territoire/lieux'
import styles from './traffic.module.css'

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date())
const coordinate = (point: TrafficPoint | null) => point ? `${point[1].toFixed(5)}, ${point[0].toFixed(5)}` : 'Aucun point'
const levelOptions = Object.entries(LEVELS).map(([key, text]) => <option key={key} value={key}>{text}</option>)
const count = (value: string) => value === '' ? null : Number(value)
type Props = {
  entry: TrafficEntry
  workspace: TrafficWorkspace
  onChange: (entry: TrafficEntry) => void
  drawing: Drawing | null
  onDrawing: (mode: Drawing | null) => void
  onClose: () => void
  onSaved: () => Promise<void>
}

export function blankTrafficEntry(kind: TrafficEntry['kind'], governorate: string, stationId = '', segmentId = ''): TrafficEntry {
  if (kind === 'segment') return { kind, data: { code: '', name: '', governorate, roadClass: 'NATIONAL', geometry: [], geometrySource: 'Tracé saisi sur le fond BLACK BARIL', measurement: null } }
  if (kind === 'link') return { kind, data: { stationId, segmentId, direction: 'UNKNOWN', observedOn: today(), source: '' } }
  return { kind, data: { name: '', governorate, zoneType: 'OTHER', point: [0, 0], polygon: null, segmentIds: [], density: 'UNKNOWN', activity: 'UNKNOWN',
    accessibility: 'UNKNOWN', observedOn: today(), source: '', note: '', population: null } }
}

export function TrafficEditor({ entry, workspace, onChange, drawing, onDrawing, onClose, onSaved }: Props) {
  const lieu = useNomLieu()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = trafficEntry.safeParse(entry)
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[1]
      const message = field === 'point' ? 'Placez le repère sur la carte.' : field === 'geometry' ? 'Tracez au moins deux points sur la carte.' : parsed.error.issues[0]?.message
      setError(message || 'Vérifiez les champs de la fiche.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/traffic', { method: entry.entry ? 'PATCH' : 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) })
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Enregistrement indisponible.')
      await onSaved()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Enregistrement indisponible.')
    } finally {
      setBusy(false)
    }
  }
  const draw = (mode: Drawing, title: string) => <Button type="button" size="sm" variant={drawing === mode ? 'default' : 'outline'} aria-pressed={drawing === mode}
    onClick={() => onDrawing(drawing === mode ? null : mode)}><MapPin aria-hidden/>{drawing === mode ? 'Terminer le tracé' : title}</Button>
  const data = entry.data
  return <form className={styles.editor} onSubmit={save}>
    <header className={styles.cardHead}><div><p>{entry.entry ? 'Modification' : 'Nouvelle fiche'}</p><h2>{entry.kind === 'segment' ? 'Tronçon routier' : entry.kind === 'zone' ? 'Zone ou cité' : 'Accès d’une station'}</h2></div>
      <Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onClose}><X/></Button>
    </header>
    {entry.kind !== 'link' && 'governorate' in data && <label>Gouvernorat<select value={data.governorate} disabled={Boolean(entry.entry)}
      onChange={event => {
        const governorate = event.target.value
        if (entry.kind === 'segment') onChange({ ...entry, data: { ...entry.data, governorate } })
        else if (entry.kind === 'zone') onChange({ ...entry, data: { ...entry.data, governorate, segmentIds: [] } })
      }}>{workspace.governorates.map(name => <option key={name} value={name}>{lieu.gouv(name)}</option>)}</select></label>}
    {entry.kind === 'segment' && (() => {
      const row = entry.data, measurement = row.measurement
      const update = (patch: Partial<typeof row>) => onChange({ ...entry, data: { ...row, ...patch } })
      const updateMeasure = (patch: Partial<NonNullable<typeof measurement>>) => {
        if (measurement) update({ measurement: { ...measurement, ...patch } })
      }
      return <>
        <div className={styles.pair}><label>Code de l’axe<input required maxLength={20} value={row.code} placeholder="RR81" onChange={e => update({ code: e.target.value })}/></label>
          <label>Type de route<select value={row.roadClass} onChange={e => update({ roadClass: e.target.value as typeof row.roadClass })}>
            {Object.entries(ROAD_CLASSES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label></div>
        <label>Tronçon et orientation<input required maxLength={120} value={row.name} placeholder="Départ → arrivée" onChange={e => update({ name: e.target.value })}/></label>
        <label>Source du tracé<input required maxLength={240} value={row.geometrySource} onChange={e => update({ geometrySource: e.target.value })}/></label>
        <div className={styles.drawTools}>{draw('line', 'Tracer sur la carte')}
          {row.geometry.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => update({ geometry: row.geometry[0].length > 1 ? [row.geometry[0].slice(0, -1)] : [] })}>Annuler le dernier point</Button>}
        </div>
        <p className={styles.fieldNote}>{row.geometry.flat().length} point(s) de tracé</p>
        <label className={styles.check}><input type="checkbox" checked={Boolean(measurement)} onChange={e => update({
          measurement: e.target.checked ? { kind: 'ANNUAL', year: new Date().getFullYear(), vehicles: 0, heavyPct: null, post: '', source: '', url: '', note: '', point: null } : null,
        })}/>Ajouter un comptage</label>
        {measurement && <>
          <label>Nature de la donnée<select value={measurement.kind} onChange={e => updateMeasure({ kind: e.target.value as typeof measurement.kind })}>
            {Object.entries(MEASURE_TYPES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          <div className={styles.pair}><label>Année<input required type="number" min="1960" max="2100" value={measurement.year || ''} onChange={e => updateMeasure({ year: Number(e.target.value) })}/></label>
            <label>Véhicules par jour<input required type="number" min="1" value={measurement.vehicles || ''} onChange={e => updateMeasure({ vehicles: Number(e.target.value) })}/></label></div>
          <div className={styles.pair}><label>Poids lourds (%)<input type="number" step=".01" min="0" max="100" value={measurement.heavyPct ?? ''} onChange={e => updateMeasure({ heavyPct: count(e.target.value) })}/></label>
            <label>Poste de comptage<input required value={measurement.post} placeholder="PK 2, carrefour…" onChange={e => updateMeasure({ post: e.target.value })}/></label></div>
          <label>Source du comptage<input required value={measurement.source} onChange={e => updateMeasure({ source: e.target.value })}/></label>
          <label>Lien de la source<input type="url" value={measurement.url} onChange={e => updateMeasure({ url: e.target.value })}/></label>
          <label>Précisions de mesure<textarea maxLength={300} value={measurement.note} onChange={e => updateMeasure({ note: e.target.value })}/></label>
          <div className={styles.drawTools}>{draw('count', 'Placer le poste')}<small>{coordinate(measurement.point)}</small></div>
        </>}
      </>
    })()}
    {entry.kind === 'zone' && (() => {
      const row = entry.data, population = row.population
      const update = (patch: Partial<typeof row>) => onChange({ ...entry, data: { ...row, ...patch } })
      const candidates = workspace.segments.filter(segment => segment.governorate === row.governorate)
      const updatePopulation = (patch: Partial<NonNullable<typeof population>>) => {
        if (population) update({ population: { ...population, ...patch } })
      }
      return <>
        <label>Nom de la zone<input required maxLength={120} value={row.name} onChange={e => update({ name: e.target.value })}/></label>
        <label>Type de zone<select value={row.zoneType} onChange={e => update({ zoneType: e.target.value as typeof row.zoneType })}>
          {Object.entries(ZONE_TYPES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <div className={styles.drawTools}>{draw('point', 'Placer le repère')}{draw('polygon', 'Tracer le périmètre')}</div>
        <div className={styles.drawTools}><small>{coordinate(row.point[0] ? row.point : null)} · {row.polygon?.length ?? 0} sommet(s)</small>
          {!!row.polygon?.length && <Button type="button" size="sm" variant="ghost" onClick={() => update({ polygon: row.polygon!.length > 1 ? row.polygon!.slice(0, -1) : null })}>Annuler le dernier sommet</Button>}
        </div>
        {candidates.length > 0 && <fieldset className={styles.roadChecks}><legend>Axes associés</legend>{candidates.map(segment =>
          <label key={segment.id} className={styles.check}><input type="checkbox" checked={row.segmentIds.includes(segment.id)}
            onChange={e => update({ segmentIds: e.target.checked ? [...row.segmentIds, segment.id] : row.segmentIds.filter(id => id !== segment.id) })}/>{segment.code} · {segment.name}</label>)}</fieldset>}
        <div className={styles.thirds}>
          <label>Densité<select value={row.density} onChange={e => update({ density: e.target.value as typeof row.density })}>{levelOptions}</select></label>
          <label>Activité<select value={row.activity} onChange={e => update({ activity: e.target.value as typeof row.activity })}>{levelOptions}</select></label>
          <label>Accès<select value={row.accessibility} onChange={e => update({ accessibility: e.target.value as typeof row.accessibility })}>{levelOptions}</select></label>
        </div>
        <label>Observation terrain<textarea maxLength={800} value={row.note} onChange={e => update({ note: e.target.value })}/></label>
        <label>Source de la fiche<input required maxLength={240} value={row.source} onChange={e => update({ source: e.target.value })}/></label>
        <label>Date d’observation<input type="date" value={row.observedOn ?? ''} onChange={e => update({ observedOn: e.target.value || null })}/></label>
        <label className={styles.check}><input type="checkbox" checked={Boolean(population)} onChange={e => update({
          population: e.target.checked ? { value: 0, year: 2024, scope: '', source: '' } : null,
        })}/>Ajouter une donnée de population</label>
        {population && <>
          <div className={styles.pair}><label>Nombre d’habitants<input required type="number" min="0" value={population.value} onChange={e => updatePopulation({ value: Number(e.target.value) })}/></label>
            <label>Année<input required type="number" value={population.year || ''} onChange={e => updatePopulation({ year: Number(e.target.value) })}/></label></div>
          <label>Périmètre de la statistique<input required value={population.scope} placeholder="Ex. secteur INS Bouhajla Centre" onChange={e => updatePopulation({ scope: e.target.value })}/></label>
          <label>Source démographique<input required value={population.source} onChange={e => updatePopulation({ source: e.target.value })}/></label>
        </>}
      </>
    })()}
    {entry.kind === 'link' && (() => {
      const row = entry.data
      const station = workspace.stations.find(station => station.id === row.stationId)
      const roads = workspace.segments.filter(segment => segment.governorate === station?.governorate)
      const sales = row.sales
      const update = (patch: Partial<typeof row>) => onChange({ ...entry, data: { ...row, ...patch } })
      const updateSales = (patch: Partial<NonNullable<typeof sales>>) => {
        if (sales) update({ sales: { ...sales, ...patch } })
      }
      return <>
        <label>Station<select required value={row.stationId} disabled={Boolean(entry.entry)} onChange={e => {
          const { sales: previousSales, ...rest } = row
          onChange({ ...entry, data: { ...rest, stationId: e.target.value, segmentId: '', ...(previousSales === undefined ? {} : { direction: 'UNKNOWN' }) } })
        }}><option value="">Choisir une station</option>{workspace.stations.map(station => <option key={station.id} value={station.id}>{station.name} · {lieu.gouv(station.governorate)}</option>)}</select></label>
        <label>Tronçon<select required value={row.segmentId} disabled={Boolean(entry.entry)} onChange={e => update({ segmentId: e.target.value })}>
          <option value="">Choisir un tronçon</option>{roads.map(segment => <option key={segment.id} value={segment.id}>{segment.code} · {segment.name}</option>)}</select></label>
        <label>Sens desservi<select value={row.direction} onChange={e => update({ direction: e.target.value as typeof row.direction })}>
          {Object.entries(DIRECTIONS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label>Source du rattachement<input required value={row.source} maxLength={240} onChange={e => update({ source: e.target.value })}/></label>
        <label>Date de vérification<input required type="date" value={row.observedOn} onChange={e => update({ observedOn: e.target.value })}/></label>
        {station?.own && workspace.permissions.sales && <>
          <label className={styles.check}><input type="checkbox" checked={Boolean(sales)} onChange={e => update({
            sales: e.target.checked ? { kind: 'ACTUAL', litres: 0, from: today(), to: today(), source: '' } : null,
          })}/>Documenter les ventes privées</label>
          {sales && <><div className={styles.pair}>
            <label>Nature du volume<select value={sales.kind} onChange={e => updateSales({ kind: e.target.value as typeof sales.kind })}><option value="ACTUAL">Réel</option><option value="ESTIMATED">Estimé</option></select></label>
            <label>Volume (litres)<input required type="number" min="0" value={sales.litres} onChange={e => updateSales({ litres: Number(e.target.value) })}/></label>
          </div><div className={styles.pair}><label>Début de période<input required type="date" value={sales.from} onChange={e => updateSales({ from: e.target.value })}/></label>
            <label>Fin de période<input required type="date" value={sales.to} onChange={e => updateSales({ to: e.target.value })}/></label></div>
            <label>Source du volume<input required value={sales.source} onChange={e => updateSales({ source: e.target.value })}/></label></>}
        </>}
      </>
    })()}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <footer className={styles.editorActions}><Button type="button" variant="outline" onClick={onClose} disabled={busy}>Annuler</Button>
      <Button type="submit" disabled={busy}><Check/>{busy ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
