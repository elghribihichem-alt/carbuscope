import type {PreparationInput} from './preparation'
import {observation} from './contracts'
import type {VisitReport} from './report-contract'
export const MISSION_WORKSPACE_TABS=['map','stations','campaigns','forms','teams','reports'] as const
export type MissionWorkspaceTab=typeof MISSION_WORKSPACE_TABS[number]
export function mergeCampaignStations(visits:NonNullable<PreparationInput['visits']>,ids:string[]){
 const known=new Set(visits.map(v=>v.stationId))
 const additions=[...new Set(ids)].filter(id=>!known.has(id)).map(stationId=>({stationId,assigneeId:null,coordinatorId:null}))
 if(visits.length+additions.length>2000)throw Error('Une campagne accepte au maximum 2 000 stations.')
 return {visits:[...visits,...additions],added:additions.length}
}
type Bucket={sum:number;count:number}
export type QuestionAnalysis={id:string;label:string;count:number;average:number;byBrand:{label:string;count:number;average:number}[];byGovernorate:{label:string;count:number;average:number}[]}
export function analyseValidatedReports(rows:{report:VisitReport;station:{brand:string;governorat:string}}[]):QuestionAnalysis[]{
 const questions=new Map<string,{label:string;total:Bucket;brands:Map<string,Bucket>;governorates:Map<string,Bucket>}>()
 const add=(map:Map<string,Bucket>,label:string,n:number)=>{const b=map.get(label)??{sum:0,count:0};b.sum+=n;b.count++;map.set(label,b)}
 for(const {report,station} of rows)for(const raw of report.answers){
  const parsed=observation.safeParse(raw);if(!parsed.success||parsed.data.result.kind!=='RATING')continue
  const a=parsed.data,q=report.template.questions.find(q=>q.id===a.questionId&&q.kind==='RATING')
  if(!q)continue
  const n=parsed.data.result.value,item=questions.get(q.id)??{label:q.label,total:{sum:0,count:0},brands:new Map(),governorates:new Map()}
  item.total.sum+=n;item.total.count++;add(item.brands,station.brand||'Non renseignée',n);add(item.governorates,station.governorat||'Non renseigné',n);questions.set(q.id,item)
 }
 const groups=(map:Map<string,Bucket>)=>[...map].sort(([a],[b])=>a.localeCompare(b,'fr')).map(([label,b])=>({label,count:b.count,average:Math.round(b.sum/b.count*100)/100}))
 return [...questions].map(([id,q])=>({id,label:q.label,count:q.total.count,average:Math.round(q.total.sum/q.total.count*100)/100,byBrand:groups(q.brands),byGovernorate:groups(q.governorates)}))
}
