import {z} from 'zod'
import {cleDelegStation,codeGouvStation,dansDistrict,memeGouvernorat,nomDelegStation,nomGouvStation} from './territoire/station'
import {stationFieldKnown} from './station-source'
import type {StationDTO} from './types'
type LieuFiltrable=Parameters<typeof cleDelegStation>[0]
export const INTELLIGENCE_TABS=['overview','reviews','events','cross','map','cases'] as const
export const CASE_KIND='INTELLIGENCE_CASE_V1'
export const CASE_THEMES={CLEANLINESS:'Propreté',WELCOME:'Accueil',WAITING:'Attente',SERVICES:'Services',NETWORK:'Évolution du réseau',OTHER:'Autre'} as const
export const CASE_STATES={OPEN:'À examiner',VERIFYING:'En vérification',ACTING:'En traitement',CLOSED:'Clôturé'} as const
export const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s},'Date invalide.')
export const tunisDay=(d=new Date())=>{const p=new Intl.DateTimeFormat('en',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);return ['year','month','day'].map(k=>p.find(x=>x.type===k)!.value).join('-')}
export function defaultIntelligenceFilters(){const to=tunisDay(),d=new Date(to+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-89);return {from:d.toISOString().slice(0,10),to,district:'all',governorate:'all',delegationKey:'all'}}
export const intelligenceFilters=z.object({from:day,to:day,district:z.string().max(80),governorate:z.string().max(100),delegationKey:z.string().max(300)}).strict().refine(f=>f.from<=f.to,'Période inversée.').refine(f=>(Date.parse(f.to)-Date.parse(f.from))<=366*10*86400000,'Limitez la période à dix ans.')
export type IntelligenceFilters=z.infer<typeof intelligenceFilters>
export function tunisMidnight(value:string){day.parse(value);let target=Date.parse(value+'T00:00:00Z'),guess=target;for(let i=0;i<2;i++){const p=new Intl.DateTimeFormat('en',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)),v=(key:string)=>Number(p.find(x=>x.type===key)!.value),local=Date.UTC(v('year'),v('month')-1,v('day'),v('hour'),v('minute'),v('second'));guess-=local-target}return new Date(guess)}
export function reviewPeriod(from:string,to:string){if(from>to)throw Error('Période inversée.');const next=new Date(day.parse(to)+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);return {gte:tunisMidnight(from),lt:tunisMidnight(next.toISOString().slice(0,10))}}
/** Clé d'une délégation dans les filtres : son code officiel. */
export const delegationKey=cleDelegStation
export type BasicStation={id:string;code:string;name:string;brandSlug:string;brandName:string;brandColor:string;gouvernorat:string;delegation:string;governorateCode:string|null;delegationCode:string|null;lat:number|null;lng:number|null}
/** Station réduite du module : `gouvernorat` et `delegation` portent les noms choisis par l'enseigne, les codes servent aux filtres. */
export function stationDeBase(s:StationDTO):BasicStation{
 const position=(champ:'lat'|'lng',min:number,max:number)=>stationFieldKnown(s,champ)&&Number.isFinite(s[champ])&&s[champ]>=min&&s[champ]<=max?s[champ]:null
 return {id:s.id,code:s.code,name:s.name,brandSlug:s.brandSlug??'',brandName:s.brandSlug?s.brandName:'',brandColor:s.brandColor,gouvernorat:nomGouvStation(s),delegation:nomDelegStation(s),governorateCode:codeGouvStation(s),delegationCode:s.delegationCode??null,lat:position('lat',30,38),lng:position('lng',7,13)}
}
export function filterIntelligenceStations<T extends LieuFiltrable>(rows:T[],f:IntelligenceFilters,districts:{id:string;gouvernorats:string[];codes?:string[]}[]){const district=districts.find(d=>d.id===f.district);return rows.filter(s=>(f.district==='all'||(!!district&&dansDistrict(s,district)))&&(f.governorate==='all'||memeGouvernorat(s,f.governorate))&&(f.delegationKey==='all'||delegationKey(s)===f.delegationKey))}
export function filtersQuery(f:IntelligenceFilters){return new URLSearchParams({from:f.from,to:f.to,district:f.district,gouvernorat:f.governorate,delegationKey:f.delegationKey}).toString()}
export const caseSource=z.object({kind:z.enum(['REVIEW','WATCH_EVENT','MISSION_REPORT']),id:z.string().min(1).max(150)}).strict()
export type CaseSource=z.infer<typeof caseSource>
export const caseInput=z.object({title:z.string().trim().min(5).max(140),stationId:z.string().min(1).max(150),theme:z.enum(Object.keys(CASE_THEMES) as [keyof typeof CASE_THEMES,...(keyof typeof CASE_THEMES)[]]),ownerId:z.string().max(150).nullable(),priority:z.enum(['NORMAL','HIGH']),priorityReason:z.string().trim().max(300),deadline:day.nullable(),state:z.enum(['OPEN','VERIFYING','ACTING','CLOSED']),notes:z.string().trim().max(2000),closureReason:z.string().trim().max(1000),sources:z.array(caseSource).min(1).max(30)}).strict().superRefine((v,c)=>{if(new Set(v.sources.map(s=>s.kind+':'+s.id)).size!==v.sources.length)c.addIssue({code:'custom',message:'Source répétée.'});if(v.priority==='HIGH'&&v.priorityReason.length<8)c.addIssue({code:'custom',message:'Justifiez la priorité haute.'});if(v.state==='CLOSED'&&v.closureReason.length<10)c.addIssue({code:'custom',message:'La clôture exige un motif de dix caractères minimum.'})})
export type CaseInput=z.infer<typeof caseInput>
export type IntelligenceCase={id:string;version:number;input:CaseInput;createdAt:string;updatedAt:string;authorId:string;station:BasicStation;missions:{id:string;title:string;status:string;validated:number;visits:number}[];permissions:{update:boolean;prepare:boolean};history:{action:string;actorName:string;createdAt:string}[]}
export function caseModules(sources:CaseSource[]){return [...new Set(sources.map(s=>s.kind==='REVIEW'?'reviews' as const:'watch' as const))]}
export type RatingRow={stationId:string;brandSlug:string;rating:number;criteria:unknown;createdAt:Date;repliedAt:Date|null;hasReply:boolean}
export const REPUTATION_CRITERIA={proprete:'Propreté',accueil:'Accueil',rapidite:'Rapidité',services:'Services'} as const
export const BENCHMARK_POLICY={version:'REPUTATION-COHORT-1',minReviews:5,minBrands:2} as const
export function aggregateRatings(rows:RatingRow[]){const rated=rows.filter(r=>Number.isFinite(r.rating)&&r.rating>=1&&r.rating<=5),sum=rated.reduce((n,r)=>n+r.rating,0),replies=rated.filter(r=>r.hasReply),delays=replies.filter(r=>r.repliedAt).map(r=>Math.max(0,(r.repliedAt!.getTime()-r.createdAt.getTime())/3600000));return {count:rated.length,average:rated.length?sum/rated.length:null,replies:replies.length,responseRate:rated.length?replies.length/rated.length*100:null,replyDelayHours:delays.length?delays.reduce((n,d)=>n+d,0)/delays.length:null,distribution:[1,2,3,4,5].map(rating=>({rating,count:rated.filter(r=>r.rating===rating).length})),criteria:Object.entries(REPUTATION_CRITERIA).map(([key,label])=>{const values=rated.flatMap(r=>{const v=r.criteria&&typeof r.criteria==='object'?(r.criteria as Record<string,unknown>)[key]:null;return typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<=5?[v]:[]});return {key,label,count:values.length,average:values.length?values.reduce((n,v)=>n+v,0)/values.length:null}}),stations:new Set(rated.map(r=>r.stationId)).size}}
export type RatingAggregate=ReturnType<typeof aggregateRatings>
export function reputationCohort(rows:RatingRow[],ownBrand:string,from:string,to:string,restrictedNetwork=false){
 const valid=rows.filter(r=>Number.isFinite(r.rating)&&r.rating>=1&&r.rating<=5),own=valid.filter(r=>r.brandSlug===ownBrand),others=valid.filter(r=>r.brandSlug!==ownBrand)
 const sufficient=(sample:RatingRow[])=>sample.length>=BENCHMARK_POLICY.minReviews&&new Set(sample.map(r=>r.brandSlug)).size>=BENCHMARK_POLICY.minBrands
 const available=!restrictedNetwork&&sufficient(others),months:string[]=[];let current=from.slice(0,7)
 while(current<=to.slice(0,7)&&months.length<240){months.push(current);const d=new Date(current+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);current=d.toISOString().slice(0,7)}
 const benchmark=available?aggregateRatings(others):null
 if(benchmark)benchmark.criteria=benchmark.criteria.map(c=>{const sample=others.filter(r=>{const v=r.criteria&&typeof r.criteria==='object'?(r.criteria as Record<string,unknown>)[c.key]:null;return typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<=5});return sufficient(sample)?c:{...c,count:0,average:null}})
 return {method:BENCHMARK_POLICY,own:aggregateRatings(own),others:benchmark,benchmarkState:available?'AVAILABLE' as const:restrictedNetwork?'RESTRICTED' as const:'INSUFFICIENT' as const,trend:months.map(month=>{const a=aggregateRatings(own.filter(r=>tunisDay(r.createdAt).startsWith(month))),sample=others.filter(r=>tunisDay(r.createdAt).startsWith(month)),b=available&&sufficient(sample)?aggregateRatings(sample):null;return {month,own:a.average,ownCount:a.count,others:b?.average??null,othersCount:b?.count??null}})}
}
export type ReputationCohort=ReturnType<typeof reputationCohort>
