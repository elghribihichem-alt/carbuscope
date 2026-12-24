import {z} from 'zod'
import type {StationDTO} from './types'
import {SERVICE_LABELS,STATUS_LABELS} from './types'
import {stationFieldKnown,stationServiceKnown} from './station-source'
import {codeGouvStation,dansDistrict,memeDelegation,memeGouvernorat,nomDelegStation,nomGouvStation} from './territoire/station'

export const DIMENSIONS={brand:'Enseigne',district:'District',governorate:'Gouvernorat',delegation:'Délégation',status:'État',category:'Catégorie',road:'Réseau routier',service:'Service'} as const
export type Dimension=keyof typeof DIMENSIONS
export type DistrictReference={id:string;name:string;gouvernorats:string[];codes?:string[]}
export const filterSchema=z.object({scope:z.enum(['own','all','competitors']),status:z.enum(['all','ACTIVE','RENOVATION','PROJECT','CLOSED','UNKNOWN','BRAND_CHANGE','TENSION']),search:z.string().max(200),district:z.string().max(80),governorate:z.string().max(100),delegation:z.string().max(150),category:z.enum(['all','unrated','A','B','C','D']),service:z.string().max(80),road:z.string().max(30)}).strict()
export type StatisticsFilters=z.infer<typeof filterSchema>
export const DEFAULT_FILTERS:StatisticsFilters={scope:'own',status:'all',search:'',district:'all',governorate:'all',delegation:'all',category:'all',service:'all',road:'all'}
export const NETWORK_BRANDS={agil:'Agil',shell:'Shell',ola:'OLA Energy',staroil:'Staroil',totalenergies:'TotalEnergies'} as const
export type NetworkBrand=keyof typeof NETWORK_BRANDS
const brandSchema=z.enum(['agil','shell','ola','staroil','totalenergies'])
export const comparisonSchema=z.object({mode:z.enum(['off','rivals','all','custom']),brands:z.array(brandSchema).max(5),reference:brandSchema.nullable()}).strict().superRefine((c,ctx)=>{
 if(new Set(c.brands).size!==c.brands.length)ctx.addIssue({code:'custom',message:'Chaque enseigne doit être sélectionnée une seule fois.'})
 if(c.mode==='custom'&&c.brands.length<2)ctx.addIssue({code:'custom',message:'Sélectionnez entre deux et cinq enseignes.'})
 if(c.mode==='custom'&&c.reference&&!c.brands.includes(c.reference))ctx.addIssue({code:'custom',message:'La référence doit faire partie des enseignes comparées.'})
 if(c.mode!=='custom'&&c.brands.length)ctx.addIssue({code:'custom',message:'La sélection libre concerne uniquement le mode personnalisé.'})
 if((c.mode==='rivals'||c.mode==='off')&&c.reference!==null)ctx.addIssue({code:'custom',message:'Ce mode ne permet pas de choisir une référence.'})
})
export type NetworkComparison=z.infer<typeof comparisonSchema>
export const definitionSchema=z.object({filters:filterSchema,dimension:z.enum(['brand','district','governorate','delegation','status','category','road','service']),cross:z.enum(['none','brand','district','status','category']),measure:z.enum(['count','share','coverage','density']),chart:z.enum(['bar','stacked','donut','matrix']),service:z.string().max(80),drill:z.string().max(300).nullable(),comparison:comparisonSchema.optional()}).strict().superRefine((d,ctx)=>{
 if(d.cross===d.dimension)ctx.addIssue({code:'custom',message:'Choisissez deux dimensions différentes.'})
 if(d.measure==='coverage'&&!d.service)ctx.addIssue({code:'custom',message:'Sélectionnez le service à mesurer.'})
 if(d.measure==='density'&&!MESURE_TERRITORIALE.includes(d.dimension))ctx.addIssue({code:'custom',message:'La mesure par habitant s’applique aux gouvernorats et aux délégations.'})
 if(d.chart==='donut'&&(d.cross!=='none'||d.dimension==='service'||d.dimension==='road'||d.measure==='coverage'||d.measure==='density'))ctx.addIssue({code:'custom',message:'Le diagramme circulaire nécessite des groupes exclusifs et une mesure de répartition.'})
 if(d.chart==='stacked'&&(d.cross==='none'||d.measure==='coverage'||d.measure==='density'))ctx.addIssue({code:'custom',message:'Les barres empilées nécessitent un croisement et une mesure de répartition.'})
})
export type StatisticsDefinition=z.infer<typeof definitionSchema>
export const defaultDefinition=(filters:StatisticsFilters):StatisticsDefinition=>({filters,dimension:'governorate',cross:'none',measure:'count',chart:'bar',service:'boutique',drill:null})
export const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/^la manouba$/,'manouba').replace(/^kef$/,'le kef')
const missing={key:'__missing',label:'Non renseigné'}
export function members(s:StationDTO,dimension:Dimension,districts:DistrictReference[]):{key:string;label:string}[]{
 const value=(key:string|null|undefined,label=key)=>key?.trim()?[{key,label:label||key}]:[missing]
 switch(dimension){
  case 'brand':return value(s.brandSlug,s.brandName)
  // Référentiel territorial (R4c) : regroupement par CODE, libellé au nom de l'enseigne. Station sans code : ancien nom.
  case 'district':{const district=districts.find(d=>dansDistrict(s,d));return value(district?.id,district?.name)}
  case 'governorate':return value(codeGouvStation(s)??s.gouvernorat,nomGouvStation(s))
  case 'delegation':return s.delegationCode?[{key:s.delegationCode,label:`${nomDelegStation(s)} · ${nomGouvStation(s)}`}]:nomDelegStation(s).trim()?[{key:JSON.stringify([s.gouvernorat,s.delegation]),label:`${s.delegation} · ${nomGouvStation(s)}`}]:[missing]
  case 'status':return value(s.status,STATUS_LABELS[s.status])
  case 'category':return value(s.classification?.category)
  case 'road':return s.roadLinks?.length?Array.from(new Set(s.roadLinks.map(r=>r.code))).map(code=>({key:code,label:code})):[missing]
  case 'service':return s.services.length?Array.from(new Set(s.services)).map(code=>({key:code,label:SERVICE_LABELS[code]??code})):[{key:'__none',label:'Aucun service renseigné'}]
 }
}
/** Analyse enregistrée avant le lot R4c : son « zoom » désigne un lieu par son nom, plus par son code. */
function ancienneCle(s:StationDTO,dimension:Dimension,cle:string){
 if(dimension==='governorate')return !/^TN-/.test(cle)&&memeGouvernorat(s,cle)
 if(dimension==='delegation')return cle===JSON.stringify([s.gouvernorat,s.delegation])
 return false
}
export function filterStations(rows:StationDTO[],f:StatisticsFilters,brandSlug:string|null,districts:DistrictReference[]){
 const district=districts.find(d=>d.id===f.district),q=norm(f.search)
 if(f.district!=='all'&&!district)return []
 return rows.filter(s=>(f.scope==='all'||(f.scope==='own'?s.brandSlug===brandSlug:s.brandSlug!==brandSlug))
 &&(!district||dansDistrict(s,district))
 &&(f.governorate==='all'||memeGouvernorat(s,f.governorate))&&(f.delegation==='all'||memeDelegation(s,f.delegation))
 &&(f.status==='all'||(f.status==='TENSION'?s.status==='ACTIVE'&&stationFieldKnown(s,'traffic')&&s.traffic<1100:s.status===f.status))
 &&(f.category==='all'||(f.category==='unrated'?!s.classification:s.classification?.category===f.category))
 &&(f.service==='all'||s.services.includes(f.service))&&(f.road==='all'||(f.road==='unassigned'?!s.roadLinks?.length:s.roadLinks?.some(r=>r.code===f.road)))
 &&(!q||norm(`${s.name} ${s.brandName} ${s.code} ${nomGouvStation(s)} ${nomDelegStation(s)} ${s.gouvernorat} ${s.delegation} ${s.address}`).includes(q)))
}
export type StatisticsCell={count:number;covered:number;value:number}
export type StatisticsRow=StatisticsCell&{key:string;label:string;cells:Record<string,StatisticsCell>;population?:number|null}
export type ComparisonLine={key:string;label:string;total:number;active:number;servicePresent:number;servicesKnown:number;classified:number;roadAssigned:number;activeRate:number|null;serviceRate:number|null;activeGap:number|null;serviceGap:number|null}
export type ComparisonResult={mode:NetworkComparison['mode'];reference:string|null;lines:ComparisonLine[];service:string}
export type StatisticsResult={total:number;active:number;statusKnown?:number;brands:number;missing:number;classified:number;roadAssigned:number;groups:StatisticsRow[];columns:{key:string;label:string}[];overlapping:boolean;latestVerification:string|null;oldestVerification:string|null;verified:number;drillLabel:string|null;comparison?:ComparisonResult}
export function selectStatisticsRows(input:StationDTO[],d:StatisticsDefinition,districts:DistrictReference[]){
 const c=d.comparison
 let rows=c&&c.mode!=='off'?input.filter(s=>s.brandSlug&&Object.hasOwn(NETWORK_BRANDS,s.brandSlug)&&(c.mode!=='custom'||c.brands.includes(s.brandSlug as NetworkBrand))):input
 if(d.drill){const drill=d.drill;rows=rows.filter(s=>members(s,d.dimension,districts).some(m=>m.key===drill)||ancienneCle(s,d.dimension,drill))}
 return rows
}
function compareNetworks(rows:StationDTO[],c:NetworkComparison,service:string,ownBrand:string|null):ComparisonResult{
 const keys=c.mode==='rivals'?[ownBrand??'__unassigned','__rivals']:c.mode==='custom'?c.brands:Object.keys(NETWORK_BRANDS)
 const lines:ComparisonLine[]=keys.map(key=>{
  const group=rows.filter(s=>key==='__rivals'?s.brandSlug!==ownBrand:s.brandSlug===key),total=group.length,active=group.filter(s=>s.status==='ACTIVE').length,servicePresent=group.filter(s=>s.services.includes(service)).length
  return {key,label:key==='__rivals'?'Concurrents réunis':NETWORK_BRANDS[key as NetworkBrand]??'Enseigne non affectée',total,active,servicePresent,servicesKnown:group.filter(s=>s.services.length>0).length,classified:group.filter(s=>s.classification).length,roadAssigned:group.filter(s=>s.roadLinks?.length).length,activeRate:total&&group.every(s=>s.status!=='UNKNOWN')?100*active/total:null,serviceRate:total&&group.every(s=>stationServiceKnown(s,service))?100*servicePresent/total:null,activeGap:null,serviceGap:null}
 })
 const reference=c.mode==='rivals'?ownBrand:c.reference??(keys.includes(ownBrand??'')?ownBrand:keys[0]??null),baseline=lines.find(line=>line.key===reference)
 for(const line of lines){line.activeGap=line.activeRate!==null&&baseline?.activeRate!=null?line.activeRate-baseline.activeRate:null;line.serviceGap=line.serviceRate!==null&&baseline?.serviceRate!=null?line.serviceRate-baseline.serviceRate:null}
 return {mode:c.mode,reference,lines,service}
}
/** Mesures exprimées en pourcentage (les autres sont des nombres). */
export const mesureEnPourcentage=(m:StatisticsDefinition['measure'])=>m==='share'||m==='coverage'
/** Dimensions qui acceptent la mesure par habitant. */
export const MESURE_TERRITORIALE:Dimension[]=['governorate','delegation']
/** Code officiel d'un groupe de gouvernorat ou de délégation, clé de administrativePopulation ; null sinon. */
const clePopulation=(key:string)=>/^TN-\d{2}$/.test(key)||/^DIS-/.test(key)?key:null
export function analyzeStations(input:StationDTO[],d:StatisticsDefinition,districts:DistrictReference[],ownBrand:string|null=null,populations:Record<string,number>|null=null):StatisticsResult{
 const rows=selectStatisticsRows(input,d,districts)
 const groups=new Map<string,StatisticsRow>(),columns=new Map<string,string>()
 let missingCount=0
 for(const s of rows){
  const ms=members(s,d.dimension,districts),cs=d.cross==='none'?[{key:'total',label:'Ensemble'}]:members(s,d.cross,districts)
  if(ms.some(m=>m.key==='__missing'||m.key==='__none'))missingCount++
  for(const m of ms){
   let group=groups.get(m.key);if(!group){group={...m,count:0,covered:0,value:0,cells:{}};groups.set(m.key,group)}
   group.count++;if(s.services.includes(d.service))group.covered++
   for(const c of cs){columns.set(c.key,c.label);const cell=group.cells[c.key]??={count:0,covered:0,value:0};cell.count++;if(s.services.includes(d.service))cell.covered++}
  }
 }
 const val=(cell:StatisticsCell,pop:number|null=null)=>d.measure==='density'?(pop?Math.round(cell.count*1e6/pop)/10:0):d.measure==='coverage'?(cell.count?100*cell.covered/cell.count:0):d.measure==='share'?(rows.length?100*cell.count/rows.length:0):cell.count
 const result=Array.from(groups.values());for(const g of result){const k=clePopulation(g.key),pop=k&&populations?populations[k]??null:null;if(d.measure==='density'||populations)g.population=pop;g.value=val(g,pop);for(const c of Object.values(g.cells))c.value=val(c,pop)}
 result.sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label,'fr'))
 const dates=rows.map(s=>s.lastVerified).filter(v=>Boolean(v)&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b))
 return {total:rows.length,active:rows.filter(s=>s.status==='ACTIVE').length,statusKnown:rows.filter(s=>s.status!=='UNKNOWN').length,brands:new Set(rows.map(s=>s.brandSlug).filter(Boolean)).size,missing:missingCount,classified:rows.filter(s=>s.classification).length,roadAssigned:rows.filter(s=>s.roadLinks?.length).length,groups:result,columns:Array.from(columns,([key,label])=>({key,label})).sort((a,b)=>a.label.localeCompare(b.label,'fr')),overlapping:d.dimension==='road'||d.dimension==='service',latestVerification:dates.at(-1)??null,oldestVerification:dates[0]??null,verified:dates.length,drillLabel:d.drill?result.find(g=>g.key===d.drill)?.label??'Groupe sans résultat':null,...(d.comparison&&d.comparison.mode!=='off'?{comparison:compareNetworks(rows,d.comparison,d.service,ownBrand)}:{})}
}
export const MEASURES={count:'Nombre de stations',share:'Part du périmètre (%)',coverage:'Stations mentionnant un service (%)',density:'Stations pour 100 000 habitants'} as const
export type ReportState='INITIAL'|'DRAFT'|'FINAL'|'ARCHIVED'
export const REPORT_STATES:Record<ReportState,string>={INITIAL:'Initial',DRAFT:'Brouillon',FINAL:'Finalisé',ARCHIVED:'Archivé'}
export type StatisticsSnapshot={schemaVersion:1;tenantName:string;definition:StatisticsDefinition;result:StatisticsResult;stationIds:string[];generatedAt:string;source:string;districts:DistrictReference[]}
export type StatisticsDocument={id:string;kind:'analysis'|'report';title:string;ownerId:string;ownerName:string;version:number;state:ReportState;definition:StatisticsDefinition;snapshot:StatisticsSnapshot|null;parentId:string|null;createdAt:string;updatedAt:string}
export function nextReportState(current:ReportState,action:string):ReportState|null{
 if(current==='INITIAL'&&action==='draft')return 'DRAFT'
 if(current==='DRAFT'&&action==='finalize')return 'FINAL'
 if(current==='FINAL'&&action==='archive')return 'ARCHIVED'
 if((current==='INITIAL'||current==='DRAFT')&&action==='refresh')return current
 return null
}
