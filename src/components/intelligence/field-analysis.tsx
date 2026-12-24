'use client'
import {Download} from 'lucide-react'
import {toast} from 'sonner'
import {Button} from '@/components/ui/button'
import {filtersQuery,type IntelligenceFilters} from '@/lib/intelligence'
import {number,type WorkspaceData} from './types'
export function FieldAnalysis({data,filters,canExport}:{data:WorkspaceData['field'];filters:IntelligenceFilters;canExport:boolean}){
 async function exportField(){try{const r=await fetch('/api/intelligence/field-export?'+filtersQuery(filters));if(!r.ok)throw Error((await r.json()).error??'Export refusé.');const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='black-baril-veille-terrain.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){toast.error(e instanceof Error?e.message:'Export impossible.')}}
 if(data.state!=='AVAILABLE')return <p className="bi-note">La consultation des analyses terrain exige les droits Veille et Missions.</p>
 const groups=new Map<string,{label:string;template:string;values:number[]}>()
 for(const r of data.reports)for(const a of r.answers){if(a.kind!=='RATING'||typeof a.value!=='number')continue;const key=JSON.stringify([r.templateId,r.templateVersion,a.questionId]),g=groups.get(key)??{label:a.label,template:r.templateName+' · v'+r.templateVersion,values:[]};g.values.push(a.value);groups.set(key,g)}
 return <section aria-label="Analyse des contrôles terrain"><div className="bi-tools"><h2>Analyse des contrôles · notes sur 10</h2>{canExport&&<Button size="sm" variant="outline" onClick={()=>void exportField()}><Download/>Exporter les contrôles JSON</Button>}</div><p className="bi-caption">Source : rapports validés de vos agents · période de réception dans Missions · agrégation séparée par question et version de formulaire. Les réponses qualitatives restent dans le détail du contrôle.</p><div className="bi-table-wrap"><table className="bi-table"><thead><tr><th>Question observée</th><th>Formulaire conservé</th><th>Notes disponibles</th><th>Moyenne /10</th></tr></thead><tbody>{[...groups.entries()].map(([key,g])=><tr key={key}><td>{g.label}</td><td>{g.template}</td><td>{g.values.length}</td><td>{number(g.values.reduce((n,v)=>n+v,0)/g.values.length)}</td></tr>)}</tbody></table>{!groups.size&&<p className="bi-empty">Aucune note terrain disponible dans cette sélection.</p>}</div></section>
}
