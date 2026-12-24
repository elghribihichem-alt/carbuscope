'use client'

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { REPORT_MAP_H, REPORT_MAP_W, REPORT_PALETTE, reportMapPath, type ReportVisuals } from '@/lib/report-visuals'

export function ReportVisualOverview({ visuals }: { visuals: ReportVisuals }) {
  const maximum = Math.max(1, ...visuals.bars.rows.map(row => row.own + row.rivals))
  return <section className="grid gap-3" aria-label="Cartes et graphiques du rapport">
    {visuals.maps.length ? <div className="grid gap-3 md:grid-cols-2">{visuals.maps.map(map => <figure className="min-w-0 rounded-lg border bg-card p-3" key={map.title}>
      <figcaption className="mb-2 text-sm font-semibold">{map.title}</figcaption>
      <svg viewBox={`0 0 ${REPORT_MAP_W} ${REPORT_MAP_H}`} role="img" aria-label={map.title} className="w-full rounded bg-[#f0f5f1]">
        {map.areas.map(area => <path key={area.label} d={reportMapPath(area.rings)} fillRule="evenodd" fill="#dfeae1" stroke="#587667" strokeWidth=".35"><title>{area.label}</title></path>)}
        {map.points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r=".65" fill={point.own ? REPORT_PALETTE[0] : REPORT_PALETTE[1]} fillOpacity=".82" />)}
        {map.areas.length<=8&&map.areas.map((area,index)=>area.labelAt&&<text key={area.label} x={area.labelAt[0]} y={area.labelAt[1]} textAnchor="middle" fontSize="2.6" fontWeight="600" fill="#243932" stroke="#f2f6f2" strokeWidth=".6" paintOrder="stroke">{map.areas.length===1?area.label:index+1}</text>)}
      </svg>
      {map.areas.length>1&&map.areas.length<=8&&<p className="mt-1 text-xs text-muted-foreground">{map.areas.map((area,index)=>(index+1)+' '+area.label).join(' · ')}</p>}
      <p className="mt-2 text-xs text-muted-foreground">Vert pour le réseau, terre cuite pour les autres enseignes. {map.omitted} station(s) sans position exploitable sur cet extrait.</p>
    </figure>)}</div> : <p className="text-xs text-muted-foreground">Extrait cartographique indisponible pour cette photographie.</p>}
    {visuals.boundary && <p className="text-xs text-muted-foreground">Limites administratives · {visuals.boundary.source} · {visuals.boundary.receivedOn}</p>}
    {(visuals.bars.rows.length > 0 || visuals.donut.total > 0) && <div className="grid items-start gap-3 lg:grid-cols-2">
      <figure className="min-w-0 rounded-lg border bg-card p-3">
        <figcaption className="text-sm font-semibold">{visuals.bars.title}</figcaption>
        {visuals.bars.rows.length ? <><p className="mb-2 text-xs text-muted-foreground">Vert pour le réseau, terre cuite pour les autres enseignes. {visuals.bars.rows.length} sur {visuals.bars.totalTerritories} gouvernorats représentés.</p>
          <ul className="space-y-2" aria-label={visuals.bars.title}>{visuals.bars.rows.map(row => <li key={row.label}>
            <div className="flex justify-between gap-2 text-xs"><span>{row.label}</span><span>{row.own} réseau · {row.rivals} autres</span></div>
            <div className="mt-1 flex h-2 overflow-hidden rounded bg-muted" aria-hidden><i style={{ width: `${100 * row.own / maximum}%`, backgroundColor: REPORT_PALETTE[0] }} /><i style={{ width: `${100 * row.rivals / maximum}%`, backgroundColor: REPORT_PALETTE[1] }} /></div>
          </li>)}</ul></> : <p className="text-xs text-muted-foreground">Aucune station dans ce périmètre.</p>}
      </figure>
      <figure className="min-w-0 rounded-lg border bg-card p-3">
        <figcaption className="text-sm font-semibold">{visuals.donut.title}</figcaption>
        {visuals.donut.total ? <><div className="relative h-44" aria-hidden><ResponsiveContainer width="100%" height="100%"><PieChart>
          <Pie data={visuals.donut.rows} nameKey="label" dataKey="count" innerRadius="52%" outerRadius="80%" stroke="none" isAnimationActive={false}>{visuals.donut.rows.map((row,index) => <Cell key={row.label} fill={REPORT_PALETTE[index]} />)}</Pie><Tooltip />
        </PieChart></ResponsiveContainer><span className="pointer-events-none absolute inset-0 grid place-items-center text-xl font-semibold">{visuals.donut.total}</span></div>
          <ul className="grid gap-1 text-xs sm:grid-cols-2" aria-label={`Répartition de ${visuals.donut.total} stations`}>{visuals.donut.rows.map((row,index) => <li key={row.label} className="flex items-center gap-2"><i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background:REPORT_PALETTE[index]}} /><span>{row.label} · {row.count}</span></li>)}</ul></> : <p className="text-xs text-muted-foreground">Aucune donnée à répartir.</p>}
      </figure>
    </div>}
  </section>
}
