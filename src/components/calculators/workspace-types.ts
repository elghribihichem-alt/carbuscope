import type {CalculationReference,ScenarioInput,ScenarioDocument} from '@/lib/calculations/contract'
import type {calculationContext} from '@/lib/calculations/context.server'
import type {summary,readCalculation} from '@/lib/calculations/repository.server'
export type ScenarioSummary=ReturnType<typeof summary>
export type WorkspaceData={context:{governorates:Awaited<ReturnType<typeof calculationContext>>['governorates'];stations:Awaited<ReturnType<typeof calculationContext>>['stations'];roads:string[]};scenarios:ScenarioSummary[];unavailable:number;permissions:{create:boolean;update:boolean;finalize:boolean;archive:boolean;export:boolean};legacyAvailable:boolean;today:string;loadedAt:string}
export type ScenarioDetail=Awaited<ReturnType<typeof readCalculation>>
export type EditorProps={data:WorkspaceData;input:ScenarioInput;detail:ScenarioDetail|null;references:CalculationReference[];busy:boolean;dirty:boolean;onInput:(input:ScenarioInput)=>void;onReferences:(input:ScenarioInput)=>Promise<void>;onSave:(calculate:boolean)=>void;onAction:(action:'FINALIZE'|'ARCHIVE'|'RESTORE'|'REVISE'|'DUPLICATE')=>void;onExport:()=>void;onEconomy:()=>void}
export async function requestJson<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{cache:'no-store',...init}),j=await r.json();if(!r.ok)throw Error(j.error??'Action impossible.');return j}
export const postJson=<T>(url:string,data:unknown)=>requestJson<T>(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
export const inputSignature=(input:ScenarioInput)=>JSON.stringify(input,(_key,value)=>value)
export const moment=(v:string)=>new Date(v).toLocaleString('fr-FR',{timeZone:'Africa/Tunis',dateStyle:'short',timeStyle:'short'})
export const STATE_LABELS={DRAFT:'Brouillon',FINAL:'Finalisé',ARCHIVED:'Archivé'} as const
export type MutationResult={doc:ScenarioDocument;replayed?:boolean}
