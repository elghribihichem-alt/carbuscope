import {z} from 'zod'
import {GOVERNORATES,HUB_CORE_SERVICES,delegationCoherente,tunisToday} from './hubs-workspace'
export const PROVIDER_KINDS={INDEPENDENT:'Atelier indépendant',NETWORK:'Atelier sous enseigne',SPECIALIST:'Spécialiste automobile'} as const
export const SERVICE_STATES={UNVERIFIED:'Non vérifié',PRESENT:'Présent',ABSENT_OBSERVED:'Absent constaté'} as const
const text=(max:number)=>z.string().trim().max(max)
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s&&s<=tunisToday()},'Date de constat invalide ou future.')
export const providerObservation=z.object({state:z.enum(['UNVERIFIED','PRESENT','ABSENT_OBSERVED']),nature:z.enum(['OBSERVATION','DECLARATION']),source:text(300),observedOn:day.nullable(),finding:text(700),capacity:z.number().finite().nonnegative().max(1e9).nullable(),capacityBasis:text(200),tariffTnd:z.number().finite().nonnegative().max(1e8).nullable(),tariffIncludes:text(300)}).strict().superRefine((v,c)=>{
 const issue=(message:string)=>c.addIssue({code:'custom',message})
 if(v.state!=='UNVERIFIED'&&(v.source.length<8||!v.observedOn||v.finding.length<10))issue('Un service renseigné exige une source, une date et un constat de dix caractères au moins.')
 if(v.state==='ABSENT_OBSERVED'&&v.nature!=='OBSERVATION')issue('Une absence constatée exige une observation, et non une simple déclaration.')
 if(v.state!=='PRESENT'&&(v.capacity!==null||v.tariffTnd!==null))issue('Capacité et tarif ne se renseignent que pour un service présent.')
 if(v.capacity!==null&&v.capacityBasis.length<5)issue('Précisez l’unité et la période de la capacité connue.')
 if(v.tariffTnd!==null&&v.tariffIncludes.length<8)issue('Précisez la prestation et le contenu du tarif connu.')
})
export const providerInput=z.object({name:z.string().trim().min(3).max(140),kind:z.enum(['INDEPENDENT','NETWORK','SPECIALIST']),network:text(120),governorate:z.enum(GOVERNORATES),delegation:text(100),address:z.string().trim().min(5).max(300),lat:z.number().finite().min(30.1).max(37.7).nullable(),lng:z.number().finite().min(7.4).max(11.95).nullable(),source:z.string().trim().min(8).max(300),observedOn:day,hours:text(300),notes:text(1000),services:z.object({VIDANGE:providerObservation,PNEUS:providerObservation,DIAGNOSTIC:providerObservation}).strict()}).strict().superRefine((v,c)=>{if((v.lat===null)!==(v.lng===null))c.addIssue({code:'custom',message:'Renseignez les deux coordonnées ou laissez-les inconnues.'});if(v.kind==='NETWORK'&&v.network.length<2)c.addIssue({code:'custom',message:'Précisez l’enseigne de l’atelier.'});if(!delegationCoherente(v))c.addIssue({code:'custom',path:['delegation'],message:'Cette délégation n’appartient pas au gouvernorat choisi.'})})
export type ProviderInput=z.infer<typeof providerInput>
export type HubProvider=ProviderInput&{id:string;code:string;version:number;archived:boolean;author:string;createdAt:string;updatedAt:string}
export type ProviderWorkspace={providers:HubProvider[];governorates:ProviderInput['governorate'][];permissions:{create:boolean;update:boolean;delete:boolean}}
export const blankObservation=():ProviderInput['services']['VIDANGE']=>({state:'UNVERIFIED',nature:'OBSERVATION',source:'',observedOn:null,finding:'',capacity:null,capacityBasis:'',tariffTnd:null,tariffIncludes:''})
export function blankProvider(governorate:ProviderInput['governorate']):ProviderInput{return {name:'',kind:'INDEPENDENT',network:'',governorate,delegation:'',address:'',lat:null,lng:null,source:'',observedOn:tunisToday(),hours:'',notes:'',services:{VIDANGE:blankObservation(),PNEUS:blankObservation(),DIAGNOSTIC:blankObservation()}}}
export function providerSummary(providers:HubProvider[]){const active=providers.filter(p=>!p.archived);return HUB_CORE_SERVICES.map(service=>({service,present:active.filter(p=>p.services[service].state==='PRESENT').length,absentObserved:active.filter(p=>p.services[service].state==='ABSENT_OBSERVED').length,unverified:active.filter(p=>p.services[service].state==='UNVERIFIED').length}))}
