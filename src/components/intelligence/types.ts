import type {reputationWorkspace} from '@/lib/tenant/reputation'
import type {caseMembers} from '@/lib/tenant/intelligence-cases'
import type {fieldIntelligence} from '@/lib/tenant/field-intelligence'
import type {watchWorkspace} from '@/lib/tenant/watch-workspace'
import type {IntelligenceCase,IntelligenceFilters,CaseSource} from '@/lib/intelligence'
export type WorkspaceData={field:Awaited<ReturnType<typeof fieldIntelligence>>;reputation:Awaited<ReturnType<typeof reputationWorkspace>>|null;cases:IntelligenceCase[];members:Awaited<ReturnType<typeof caseMembers>>;filters:IntelligenceFilters;permissions:{reviews:boolean;watch:boolean;reviewExport:boolean;watchExport:boolean};loadedAt:string}
export type WatchData=Awaited<ReturnType<typeof watchWorkspace>>
export type CaseSeed={stationId:string;title:string;source:CaseSource;relatedSources?:CaseSource[];theme?:import('@/lib/intelligence').CaseInput['theme']}
export const number=(v:number|null|undefined,digits=1)=>v==null?'—':v.toLocaleString('fr-FR',{maximumFractionDigits:digits})
export const date=(v:string)=>new Date(v).toLocaleString('fr-FR',{timeZone:'Africa/Tunis',dateStyle:'short',timeStyle:'short'})
export async function readJson<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{cache:'no-store',...init}),body=await r.json();if(!r.ok)throw Error(body.error??(r.status===409?'Ces données ont changé. Actualisez avant de réessayer.':'Action refusée.'));return body}
