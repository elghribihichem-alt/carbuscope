import {z} from 'zod'
import {defaultIntelligenceFilters,intelligenceFilters,type BasicStation,type CaseSource} from './intelligence'

export const CROSS_THEMES={
 CLEANLINESS:{label:'Propreté',criterion:'proprete',client:'Propreté perçue',field:'Propreté observée'},
 WELCOME:{label:'Accueil',criterion:'accueil',client:'Accueil vécu',field:'Accueil observé'},
 WAITING:{label:'Rapidité & attente',criterion:'rapidite',client:'Rapidité ressentie',field:'Attente observée'},
 SERVICES:{label:'Services',criterion:'services',client:'Satisfaction sur les services',field:'Services contrôlés'},
} as const
export type CrossTheme=keyof typeof CROSS_THEMES
export const crossPolicySchema=z.object({enabled:z.boolean(),minReviews:z.number().int().min(1).max(100),clientLow:z.number().int().min(1).max(4),fieldLow:z.number().int().min(1).max(9),maxGapDays:z.number().int().min(1).max(365)}).strict()
export const DEFAULT_CROSS_POLICY={enabled:false,minReviews:3,clientLow:2,fieldLow:4,maxGapDays:30} as const
export type CrossPolicy=z.infer<typeof crossPolicySchema>
export const CROSS_STATES={DESCRIPTIVE:'Deux lectures disponibles',INCOMPLETE:'Source à compléter',SPACED:'Réceptions espacées',DUAL:'Deux signaux à examiner',CLIENT:'Signal client à vérifier',FIELD:'Signal terrain à examiner',NO_TRIGGER:'Seuils non déclenchés',SMALL_SAMPLE:'Écoute client insuffisante'} as const
export type CrossState=keyof typeof CROSS_STATES
export type CrossSelection={q:string;state:string;withData:boolean}
export type ReviewBucket={rating:number;count:number;latestAt:string;latestId:string}
export type CriterionEvidence={stationId:string;key:string;buckets:ReviewBucket[]}
type EvidenceReview={id:string;stationId:string;rating:number;criteria:unknown;createdAt:Date}
/** Caller supplies authorized own-network rows only. No rival identifiers are returned. */
export function ownCriterionEvidence(rows:EvidenceReview[]):CriterionEvidence[]{
 const groups=new Map<string,CriterionEvidence>()
 for(const r of rows){if(!Number.isInteger(r.rating)||r.rating<1||r.rating>5||!Number.isFinite(r.createdAt.getTime())||!r.criteria||typeof r.criteria!=='object')continue
  for(const key of Object.values(CROSS_THEMES).map(t=>t.criterion)){const rating=(r.criteria as Record<string,unknown>)[key];if(typeof rating!=='number'||!Number.isInteger(rating)||rating<1||rating>5)continue
   const groupKey=JSON.stringify([r.stationId,key]),group=groups.get(groupKey)??{stationId:r.stationId,key,buckets:[]},at=r.createdAt.toISOString(),bucket=group.buckets.find(b=>b.rating===rating)
   if(bucket){bucket.count++;if(at>bucket.latestAt||at===bucket.latestAt&&r.id>bucket.latestId){bucket.latestAt=at;bucket.latestId=r.id}}else group.buckets.push({rating,count:1,latestAt:at,latestId:r.id})
   groups.set(groupKey,group)
  }
 }
 return [...groups.values()].map(g=>({...g,buckets:g.buckets.sort((a,b)=>a.rating-b.rating)}))
}
export type CrossReport={id:string;station:{id:string};templateId:string;templateVersion:number;templateName:string;submittedAt:string;validatedAt:string;answers:{questionId:string;label:string;theme:string;kind:string;value:string|number|null;comment:string}[]}
export type CrossQuestion={key:string;label:string;template:string;count:number;average:number;min:number;max:number}
export type CrossRow={station:BasicStation;theme:CrossTheme;client:{count:number;average:number|null;lowCount:number;latestAt:string|null;sourceId:string|null;sourceAt:string|null};field:{reports:number;ratings:number;qualitative:number;lowReports:number;latestAt:string|null;sourceId:string|null;sourceAt:string|null;questions:CrossQuestion[]};gapDays:number|null;state:CrossState;sources:CaseSource[]}
const latest=<T extends {latestAt:string}>(rows:T[])=>[...rows].sort((a,b)=>b.latestAt.localeCompare(a.latestAt))[0]
/** Juxtaposition of two sources. No conversion, weighting or pooled satisfaction score. */
export function buildCrossRows(stations:BasicStation[],evidence:CriterionEvidence[],reports:CrossReport[],theme:CrossTheme,rawPolicy:CrossPolicy):CrossRow[]{
 const policy=crossPolicySchema.parse(rawPolicy),criterion=CROSS_THEMES[theme].criterion
 return stations.map(station=>{
  const buckets=evidence.find(e=>e.stationId===station.id&&e.key===criterion)?.buckets??[],count=buckets.reduce((n,b)=>n+b.count,0),last=latest(buckets),negative=buckets.filter(b=>b.rating<=policy.clientLow),lastLow=latest(negative)
  const unique=new Map(reports.filter(r=>r.station.id===station.id&&Number.isFinite(Date.parse(r.submittedAt))).map(r=>[r.id,r])),themed=[...unique.values()].map(r=>({...r,answers:r.answers.filter(a=>a.theme===theme)})).filter(r=>r.answers.length)
  const groups=new Map<string,{label:string;template:string;values:number[]}>();let ratings=0,qualitative=0
  const rated=themed.map(r=>({...r,notes:[...new Map(r.answers.map(a=>[a.questionId,a])).values()].filter(a=>a.kind==='RATING'&&typeof a.value==='number'&&Number.isInteger(a.value)&&a.value>=1&&a.value<=10)}))
  for(const r of rated){for(const a of r.answers)if(a.kind!=='RATING')qualitative++;for(const a of r.notes){const key=JSON.stringify([r.templateId,r.templateVersion,a.questionId]),g=groups.get(key)??{label:a.label,template:r.templateName+' · v'+r.templateVersion,values:[]};g.values.push(a.value as number);groups.set(key,g);ratings++}}
  const withNotes=rated.filter(r=>r.notes.length),lowReports=withNotes.filter(r=>r.notes.some(a=>(a.value as number)<=policy.fieldLow)),lastReport=[...withNotes].sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt))[0],lastLowReport=[...lowReports].sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt))[0]
  const clientAt=last?.latestAt??null,fieldAt=lastReport?.submittedAt??null,clientSignal=negative.reduce((n,b)=>n+b.count,0)>=policy.minReviews,fieldSignal=lowReports.length>0,clientRef=policy.enabled&&clientSignal?lastLow:last,fieldRef=policy.enabled&&fieldSignal?lastLowReport:lastReport,clientSourceAt=clientRef?.latestAt??null,fieldSourceAt=fieldRef?.submittedAt??null,gapDays=clientSourceAt&&fieldSourceAt?Math.abs(Date.parse(clientSourceAt)-Date.parse(fieldSourceAt))/86400000:null
  let state:CrossState=!count||!ratings?'INCOMPLETE':gapDays!==null&&gapDays>policy.maxGapDays?'SPACED':'DESCRIPTIVE'
  if(policy.enabled&&state==='DESCRIPTIVE')state=count<policy.minReviews?'SMALL_SAMPLE':clientSignal&&fieldSignal?'DUAL':clientSignal?'CLIENT':fieldSignal?'FIELD':'NO_TRIGGER'
  const clientSource=clientRef?.latestId??null,fieldSource=fieldRef?.id??null
  return {station,theme,client:{count,average:count?buckets.reduce((n,b)=>n+b.rating*b.count,0)/count:null,lowCount:negative.reduce((n,b)=>n+b.count,0),latestAt:clientAt,sourceId:clientSource,sourceAt:clientSourceAt},field:{reports:themed.length,ratings,qualitative,lowReports:lowReports.length,latestAt:fieldAt,sourceId:fieldSource,sourceAt:fieldSourceAt,questions:[...groups].map(([key,g])=>({key,label:g.label,template:g.template,count:g.values.length,average:g.values.reduce((n,v)=>n+v,0)/g.values.length,min:Math.min(...g.values),max:Math.max(...g.values)}))},gapDays,state,sources:[...(clientSource?[{kind:'REVIEW' as const,id:clientSource}]:[]),...(fieldSource?[{kind:'MISSION_REPORT' as const,id:fieldSource}]:[])]}
 })
}
export function mergeCaseSources(existing:CaseSource[],incoming:CaseSource[]){return [...new Map([...existing,...incoming].map(s=>[s.kind+':'+s.id,s])).values()]}
export function filterCrossRows(rows:CrossRow[],selection:CrossSelection){return rows.filter(r=>(!selection.withData||r.client.count||r.field.reports)&&(selection.state==='all'||r.state===selection.state)&&[r.station.name,r.station.code,r.station.gouvernorat].join(' ').toLocaleLowerCase('fr').includes(selection.q.toLocaleLowerCase('fr')))}
export function comparisonQuery(params:URLSearchParams){
 const allowed=['from','to','district','gouvernorat','delegationKey','theme','enabled','minReviews','clientLow','fieldLow','maxGapDays','q','state','withData']
 if([...params.keys()].some(k=>!allowed.includes(k)||params.getAll(k).length!==1))throw Error('Filtres de rapprochement invalides.')
 const d=defaultIntelligenceFilters(),filters=intelligenceFilters.parse({...d,from:params.get('from')??d.from,to:params.get('to')??d.to,district:params.get('district')??'all',governorate:params.get('gouvernorat')??'all',delegationKey:params.get('delegationKey')??'all'}),bool=(key:string,fallback:boolean)=>params.has(key)?z.enum(['true','false']).parse(params.get(key))==='true':fallback
 const policy=crossPolicySchema.parse({enabled:bool('enabled',false),minReviews:params.has('minReviews')?Number(params.get('minReviews')):3,clientLow:params.has('clientLow')?Number(params.get('clientLow')):2,fieldLow:params.has('fieldLow')?Number(params.get('fieldLow')):4,maxGapDays:params.has('maxGapDays')?Number(params.get('maxGapDays')):30}),theme=z.enum(['CLEANLINESS','WELCOME','WAITING','SERVICES']).parse(params.get('theme')??'CLEANLINESS'),q=z.string().max(120).parse(params.get('q')??''),state=z.enum(['all','DESCRIPTIVE','INCOMPLETE','SPACED','DUAL','CLIENT','FIELD','NO_TRIGGER','SMALL_SAMPLE']).parse(params.get('state')??'all')
 return {filters,policy,theme,selection:{q,state,withData:bool('withData',true)}}
}
