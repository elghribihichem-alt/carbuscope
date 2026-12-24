import {z} from 'zod'
import type {SessionUser,StationDTO} from './types'
import {codeGouvernorat} from './territoire/gouvernorats'
import {dansTerritoire,gouvernoratDeDelegation} from './territoire/perimetre'
import {territoirePerimetre} from './tenant/matrix-policy'
export const SITE_KINDS={NEW_BUILD:'Création de hub',CONVERSION:'Atelier à convertir',EXISTING_HUB:'Hub existant'} as const
export const SITE_STATUSES={IDENTIFIED:'Repéré',TO_VISIT:'À prospecter',PREQUALIFIED:'Préqualifié'} as const
export const HUB_SERVICES={DIAGNOSTIC:'Diagnostic',PNEUS:'Pneumatiques',VIDANGE:'Vidange',LAVAGE:'Lavage',RECHARGE:'Recharge électrique',ACCESSOIRES:'Accessoires',AUTRE:'Autre service'} as const
export const HUB_CORE_SERVICES=['VIDANGE','PNEUS','DIAGNOSTIC'] as const
export const isCoreHubService=(service:string)=>HUB_CORE_SERVICES.some(core=>core===service)
export const GOVERNORATES=['Tunis','Ariana','Manouba','Ben Arous','Bizerte','Zaghouan','Nabeul','Béja','Jendouba','Le Kef','Siliana','Sousse','Monastir','Mahdia','Sfax','Kairouan','Kasserine','Sidi Bouzid','Gabès','Médenine','Tataouine','Gafsa','Tozeur','Kébili'] as const
/** Deux écritures d'un même gouvernorat (« Kef », « Le Kef », TN-33), comparées par le code. */
export const memeGouvernorat=(a:string,b:string)=>{const c=codeGouvernorat(a);return c?c===codeGouvernorat(b):a===b}
/** La délégation est enregistrée par son code officiel ; les anciennes saisies en texte libre restent lisibles. */
export const delegationCoherente=(v:{governorate:string;delegation:string})=>!v.delegation.startsWith('DIS-')||gouvernoratDeDelegation(v.delegation)===codeGouvernorat(v.governorate)
/** Pour la recherche en texte libre seulement. */
export const territoryKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/^la manouba$/,'manouba')
export const tunisToday=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Tunis'})
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s&&s<=tunisToday()},'Date d’observation invalide ou future.')
export const siteFields=z.object({name:z.string().trim().min(3).max(120),kind:z.enum(['NEW_BUILD','CONVERSION','EXISTING_HUB']),status:z.enum(['IDENTIFIED','TO_VISIT','PREQUALIFIED']),governorate:z.enum(GOVERNORATES),delegation:z.string().trim().max(100),address:z.string().trim().min(5).max(250),lat:z.number().finite().min(30.1).max(37.7).nullable(),lng:z.number().finite().min(7.4).max(11.95).nullable(),services:z.array(z.enum(['DIAGNOSTIC','PNEUS','VIDANGE','LAVAGE','RECHARGE','ACCESSOIRES','AUTRE'])).max(7).refine(s=>new Set(s).size===s.length,'Services dupliqués.'),surfaceM2:z.number().int().positive().max(1000000).nullable(),bays:z.number().int().positive().max(100).nullable(),sourceKind:z.enum(['FIELD','DOCUMENT','OWNER']),source:z.string().trim().min(8).max(300),observedOn:day,notes:z.string().trim().max(500)}).strict()
// Earlier records remain readable; new or edited creation programmes obey the complete hub standard.
export const siteReadSchema=siteFields.superRefine((v,c)=>{if((v.lat===null)!==(v.lng===null))c.addIssue({code:'custom',message:'Renseignez latitude et longitude ensemble, ou laissez les deux vides.'})})
export const siteSchema=siteReadSchema.superRefine((v,c)=>{if(!delegationCoherente(v))c.addIssue({code:'custom',path:['delegation'],message:'Cette délégation n’appartient pas au gouvernorat choisi.'});if(v.kind==='NEW_BUILD'&&!HUB_CORE_SERVICES.every(service=>v.services.includes(service)))c.addIssue({code:'custom',path:['services'],message:'Le programme du hub doit comprendre vidange, pneumatiques et diagnostic.'})})
export type SiteInput=z.infer<typeof siteSchema>
export function plannedHubServices(extras:SiteInput['services']):SiteInput['services']{return [...HUB_CORE_SERVICES,...extras.filter(service=>!isCoreHubService(service))]}
export function hubProgramme(site:Pick<SiteInput,'kind'|'services'>){return {target:HUB_CORE_SERVICES,observed:site.kind==='NEW_BUILD'?null:site.services,undocumented:site.kind==='NEW_BUILD'?[]:HUB_CORE_SERVICES.filter(service=>!site.services.includes(service)),earlierIncompletePlan:site.kind==='NEW_BUILD'&&!HUB_CORE_SERVICES.every(service=>site.services.includes(service))}}
export type HubSite=SiteInput&{id:string;code:string;version:number;origin:'PRIVATE'|'LEGACY';dataMode:'WORK'|'DEMO'|'UNDOCUMENTED';archived:boolean;createdAt:string|null;updatedAt:string|null;author:string;legacyStatus?:string}
export type HubStation=Pick<StationDTO,'id'|'code'|'name'|'brandSlug'|'brandName'|'gouvernorat'|'delegation'|'lat'|'lng'|'services'>&{governorateCode:string|null}
export type HubsWorkspace={sites:HubSite[];stations:HubStation[];districts:{id:string;name:string;gouvernorats:string[]}[];permissions:{create:boolean;update:boolean;delete:boolean};ownBrand:string;contextAvailable:boolean;loadedAt:string}
export type SiteFilters={search:string;kind:string;status:string;governorate:string;district:string;service:string;demo:boolean;archived:boolean}
export const initialSiteFilters=():SiteFilters=>({search:'',kind:'all',status:'all',governorate:'all',district:'all',service:'all',demo:false,archived:false})
export function locatedSite<T extends {lat:number|null;lng:number|null}>(s:T):s is T&{lat:number;lng:number}{return s.lat!==null&&s.lng!==null&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=30.1&&s.lat<=37.7&&s.lng>=7.4&&s.lng<=11.95}
/** Périmètre de la Matrice : gouvernorats entiers, ou délégation isolée quand la fiche porte son code. */
export function siteInScope(actor:SessionUser,governorate:string,delegation?:string|null){const scope=actor.matrix?.stationScope;if(!actor.tenantId||!scope)return false;const t=territoirePerimetre(scope);return !t||dansTerritoire(t,codeGouvernorat(governorate),delegation)}
/** Gouvernorats proposés à la saisie : ceux du périmètre, et ceux dont une délégation est permise. */
export function gouvernoratsAutorises(actor:SessionUser|null|undefined){const scope=actor?.matrix?.stationScope,t=scope?territoirePerimetre(scope):null;return GOVERNORATES.filter(g=>{const c=codeGouvernorat(g)!;return !t||t.codes.includes(c)||t.delegations.some(d=>gouvernoratDeDelegation(d)===c)})}
export function selectSites(sites:HubSite[],f:SiteFilters,districts:HubsWorkspace['districts']){const q=territoryKey(f.search),d=districts.find(d=>d.id===f.district);return sites.filter(s=>(f.demo||s.dataMode!=='DEMO')&&(f.archived||!s.archived)&&(f.kind==='all'||s.kind===f.kind)&&(f.status==='all'||s.status===f.status)&&(f.governorate==='all'||memeGouvernorat(s.governorate,f.governorate))&&(f.district==='all'||d?.gouvernorats.some(g=>memeGouvernorat(g,s.governorate)))&&(f.service==='all'||s.services.includes(f.service as SiteInput['services'][number]))&&(!q||territoryKey([s.name,s.code,s.address,s.source].join(' ')).includes(q)))}
