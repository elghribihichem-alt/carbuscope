'use client'
import {ResponsiveContainer,BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend,PieChart,Pie,Cell} from 'recharts'
import {useChartPalette} from '@/hooks/use-chart-palette'
import {tooltipStyle,num,pct} from '@/lib/chart'
import type {dashboardSnapshot} from '@/lib/dashboard-snapshot'
type Snapshot=ReturnType<typeof dashboardSnapshot>

export function PresenceChart({data,brand}:{data:Snapshot;brand:string}){
 return <div className="bd-presence"><div className="bd-donut" role="img" aria-label="Nombre de stations par enseigne dans le périmètre sélectionné"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip contentStyle={tooltipStyle()} formatter={v=>[`${num(Number(v))} stations`,'Référentiel']}/><Pie data={data.brands} dataKey="stations" nameKey="brand" innerRadius="68%" outerRadius="90%" stroke="var(--card)" paddingAngle={2}>{data.brands.map(b=><Cell key={b.slug} fill={b.color}/>)}</Pie></PieChart></ResponsiveContainer><div className="bd-donut-center"><strong>{num(data.stations.length)}</strong><span>stations recensées</span></div></div><ul className="bd-brand-list">{data.brands.map(b=><li key={b.slug} data-own={b.slug===brand}><span className="bd-color" style={{background:b.color}}/><span>{b.brand}{b.slug===brand&&<small>Mon enseigne</small>}</span><b>{num(b.stations)}</b><span>{pct(b.sharePct)}</span></li>)}</ul></div>
}
export function StatusChart({data,brandName}:{data:Snapshot;brandName:string}){
 const p=useChartPalette()
 return <div className="bd-chart" role="img" aria-label="États connus et états non renseignés des stations"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.statuses} layout="vertical" margin={{left:4,right:20,top:8,bottom:0}}><CartesianGrid horizontal={false} stroke={p.grid} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tick={{fill:p.axis,fontSize:10}}/><YAxis type="category" dataKey="name" width={130} tick={{fill:p.axis,fontSize:11}} tickLine={false} axisLine={false}/><Tooltip contentStyle={tooltipStyle()}/><Legend iconType="circle" wrapperStyle={{fontSize:11}}/><Bar name={brandName} dataKey="mine" stackId="state" fill={p.color(1)} maxBarSize={20}/><Bar name="Autres enseignes" dataKey="competitors" stackId="state" fill={p.color(5)} maxBarSize={20} radius={[0,4,4,0]}/></BarChart></ResponsiveContainer></div>
}
export function ServicesCoverage({data,brandName}:{data:Snapshot;brandName:string}){
 const services=data.services.filter(s=>s.mine.documented||s.rivals.documented).slice(0,6)
 if(!services.length)return <div className="bd-empty">Les services restent à documenter. Une information absente ne signifie pas qu’un service est absent sur le terrain.</div>
 return <div className="bd-services"><div className="bd-inline-legend"><span><i/>{brandName}</span><span><i/>Autres enseignes</span></div>{services.map(s=><div className="bd-service" key={s.slug}><strong>{s.name}</strong>{(['mine','rivals'] as const).map((key,i)=>{const value=s[key];return <div key={key} className="bd-service-track" data-own={i===0} title={`${value.equipped} équipées / ${value.documented} documentées`}><div className="bd-track"><span style={{width:`${value.pct??0}%`}}/></div><span>{value.pct===null?'Non renseigné':pct(value.pct)}</span><small>{value.equipped}/{value.documented}</small></div>})}</div>)}</div>
}
