'use client'
import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { aggregateLouages, lineMetrics, hourlyShare, LOUAGE_CATEGORIES, type LouageLine, type LouageGrouping, type LouageMeasure, type LouageDirection } from '@/lib/louages'
import { useNomLieu } from '@/components/territoire/lieux'
import styles from './louages.module.css'

export function LouageStatistics({ lines, multiplier, consumption, price, validEnergy, districts }: { lines: LouageLine[]; multiplier: number; consumption: number; price: number; validEnergy: boolean; districts: Record<string, string> }) {
  const lieu = useNomLieu()
  const [grouping, setGrouping] = useState<LouageGrouping>('category')
  const [measure, setMeasure] = useState<LouageMeasure>('trips')
  const [direction, setDirection] = useState<LouageDirection>('both')
  const blocked = !validEnergy && (measure === 'litres' || measure === 'cost')
  const rows = useMemo(() => aggregateLouages(lines, { grouping, measure, direction, multiplier, consumption: validEnergy ? consumption : 0, price: validEnergy ? price : 0, districts, nomGouv: lieu.gouv }), [lines, grouping, measure, direction, multiplier, consumption, price, validEnergy, districts, lieu])
  const daily = lines.reduce((sum, line) => { const value = lineMetrics(line, multiplier, 0, 0); return sum + (direction === 'both' ? value.trips : value[direction]) }, 0)
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour: `${hour}h`, value: daily * hourlyShare(hour) }))
  const measureLabels = { trips: 'Trajets simples / jour', fleet: 'Véhicules affectés', km: 'Véhicules-km / jour', litres: 'Litres consommés / jour', cost: 'Coût carburant · TND / jour' }
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  const format = (value: number) => value.toLocaleString('fr-TN', { maximumFractionDigits: 1 })
  const tooltipStyle = { background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)', fontSize: 11 }
  return <div className={styles.stats}>
    <header><div><h2>Une autre lecture du réseau</h2><p>Les filtres et la période sont communs aux trois onglets. Agrégations sur les lignes d’exemple affichées.</p></div></header>
    <div className={styles.statsControls}>
      <label>Regrouper par<select aria-label="Regrouper par" value={grouping} onChange={event => setGrouping(event.target.value as LouageGrouping)}><option value="category">Catégorie de louage</option><option value="originGovernorate">Gouvernorat d’origine</option><option value="destinationGovernorate">Gouvernorat de destination</option><option value="originDistrict">District d’origine</option><option value="destinationDistrict">District de destination</option><option value="attachment">Gare de rattachement</option></select></label>
      <label>Indicateur<select aria-label="Indicateur" value={measure} onChange={event => setMeasure(event.target.value as LouageMeasure)}>{Object.entries(measureLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Sens étudié<select aria-label="Sens étudié" value={direction} onChange={event => setDirection(event.target.value as LouageDirection)}><option value="both">Aller + retour</option><option value="outward">Aller uniquement</option><option value="inward">Retour uniquement</option></select></label>
    </div>
    <p className={styles.statsCaution}>Les regroupements territoriaux portent sur l’origine ou la destination, jamais sur des territoires traversés supposés. Les effectifs sont déclarés par ligne, sans déduplication d’un même véhicule entre lignes.</p>
    {blocked ? <p role="alert">Complétez les hypothèses énergétiques pour afficher cet indicateur.</p> : !rows.length ? <p>Aucune ligne dans les filtres actuels.</p> : <>
      <div className={styles.statsCharts}><article><h3>{measureLabels[measure]}</h3><p>Total des lignes filtrées : <strong>{format(total)}</strong></p><div style={{ height: 250, minWidth: 0 }}><ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={rows} layout="vertical" margin={{ top: 16, right: 25, left: 0, bottom: 0 }}><CartesianGrid stroke="var(--border)" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="value" name={measureLabels[measure]} fill="#138e9c" radius={[0, 4, 4, 0]} maxBarSize={24} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></article>
        <article><h3>Répartition horaire des trajets</h3><p>Profil illustratif · somme sur 24 h = {format(daily)} trajets.</p><div style={{ height: 250, minWidth: 0 }}><ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={hourly} margin={{ top: 16, right: 12, left: -20, bottom: 0 }}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="hour" interval={3} tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} /><YAxis tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="value" name="Trajets estimés dans l’heure" fill="#de9b42" radius={[3, 3, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></article></div>
      <h3 className={styles.crossTitle}>Tableau croisé · {measureLabels[measure]}</h3>
      <div className={styles.tableScroll}><table><caption className="sr-only">Croisement du regroupement choisi et des bandes de louages</caption><thead><tr><th>Regroupement</th><th>Lignes</th>{Object.entries(LOUAGE_CATEGORIES).map(([id, value]) => <th key={id}>{value.label}</th>)}<th>Total</th></tr></thead><tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td><td>{row.lineCount}</td><td>{format(row.ROUGE)}</td><td>{format(row.BLEUE)}</td><td>{format(row.JAUNE)}</td><td><strong>{format(row.value)}</strong></td></tr>)}<tr><td><strong>Total</strong></td><td>{lines.length}</td>{(['ROUGE', 'BLEUE', 'JAUNE'] as const).map(band => <td key={band}>{format(rows.reduce((sum, row) => sum + row[band], 0))}</td>)}<td><strong>{format(total)}</strong></td></tr></tbody></table></div>
    </>}
  </div>
}
