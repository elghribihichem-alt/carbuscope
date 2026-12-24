import {z} from 'zod'
import {GOVERNORATES,HUB_CORE_SERVICES,memeGouvernorat,siteInScope,tunisToday,type HubSite} from './hubs-workspace'
import type {SessionUser} from './types'
import {territorialEvidence} from './hub-territorial-evidence'
import type {HubProvider} from './hub-providers'
export const STUDY_STATES={DRAFT:'Brouillon',IN_STUDY:'En étude',IN_REVIEW:'À valider',FINAL:'Finalisée',ARCHIVED:'Archivée'} as const
export const STUDY_CLIENTS={PARTICULIERS:'Particuliers',UTILITAIRES:'Utilitaires',LOUAGES:'Louages',FLOTTES:'Flottes professionnelles',POIDS_LOURDS:'Poids lourds'} as const
export const STUDY_OUTCOMES={TO_ASSESS:'À examiner',RETAIN:'Retenu pour approfondissement',CONDITIONAL:'Retenu sous conditions',REJECT:'Non retenu dans les conditions étudiées',INSUFFICIENT:'Informations insuffisantes'} as const
export const STUDY_METHOD='HUBS-CADRAGE-1'
const id=z.string().min(1).max(150),text=(max:number)=>z.string().trim().max(max)
export const studyDay=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s&&s<=tunisToday()},'Date de référence invalide ou future.')
const check=z.object({id:z.string().uuid(),title:z.string().trim().min(3).max(140),ownerId:id,siteId:id.nullable(),blocking:z.boolean(),status:z.enum(['OPEN','DONE']),source:text(300),observedOn:studyDay.nullable(),finding:text(500)}).strict().superRefine((v,c)=>{if(v.status==='DONE'&&(v.source.length<8||!v.observedOn||v.finding.length<5))c.addIssue({code:'custom',message:'Une vérification résolue exige une source, une date et un constat factuel.'})})
const decision=z.object({siteId:id,outcome:z.enum(['TO_ASSESS','RETAIN','CONDITIONAL','REJECT','INSUFFICIENT']),priority:z.number().int().min(1).max(100).nullable(),reason:text(1000),conditions:text(1000)}).strict()
export const studyInput=z.object({title:z.string().trim().min(3).max(140),objective:z.string().trim().min(10).max(1000),ownerId:id,referenceOn:studyDay,governorates:z.array(z.enum(GOVERNORATES)).min(1).max(24),clienteles:z.array(z.enum(['PARTICULIERS','UTILITAIRES','LOUAGES','FLOTTES','POIDS_LOURDS'])).min(1).max(5),budgetTnd:z.number().finite().nonnegative().max(1e12).nullable(),horizon:text(160),candidateIds:z.array(id).max(100),providerIds:z.array(id).max(100).default([]),checks:z.array(check).max(100),territorialEvidence:z.array(territorialEvidence).max(100).default([]),decisions:z.array(decision).max(100),conclusion:text(2000)}).strict().superRefine((v,c)=>{
 for(const [name,values] of [['gouvernorats',v.governorates],['clientèles',v.clienteles],['candidats',v.candidateIds],['vérifications',v.checks.map(x=>x.id)],['décisions',v.decisions.map(x=>x.siteId)]] as const)if(new Set(values).size!==values.length)c.addIssue({code:'custom',message:`La liste des ${name} contient des doublons.`})
 if(v.decisions.length!==v.candidateIds.length||v.decisions.some(d=>!v.candidateIds.includes(d.siteId)))c.addIssue({code:'custom',message:'Chaque candidat doit avoir une ligne de décision.'})
 if(new Set(v.providerIds).size!==v.providerIds.length)c.addIssue({code:'custom',message:'Un intervenant est sélectionné plusieurs fois.'})
 if(new Set(v.territorialEvidence.map(e=>e.id)).size!==v.territorialEvidence.length)c.addIssue({code:'custom',message:'Les références territoriales contiennent des identifiants répétés.'})
 if(v.territorialEvidence.some(e=>e.governorates.some(g=>!v.governorates.includes(g))))c.addIssue({code:'custom',message:'Une référence territoriale dépasse les gouvernorats retenus pour l’étude.'})
 if(v.checks.some(check=>check.siteId&&!v.candidateIds.includes(check.siteId)))c.addIssue({code:'custom',message:'Une vérification référence un site retiré de l’étude.'})
})
export type StudyInput=z.infer<typeof studyInput>
export type StudyState=keyof typeof STUDY_STATES
export type StudySnapshot={capturedAt:string;sites:HubSite[];providers?:HubProvider[];members:StudyMember[];programme:readonly string[];method:string;evidenceMethod?:string;districts:{id:string;name:string;gouvernorats:string[]}[];limitations:string}
export type StoredStudy={input:StudyInput;status:StudyState;rootId:string;parentId:string|null;revision:number;authorId:string;author:string;reviewNote:string;archivedFrom:StudyState|null;finalizedAt:string|null;snapshot:StudySnapshot|null}
export type HubStudy=StoredStudy&{id:string;code:string;version:number;createdAt:string;updatedAt:string;candidates:HubSite[];providers?:HubProvider[];history:{action:string;actorName:string;createdAt:string}[]}
export type StudyMember={id:string;name:string;governorates:string[]|null}
export type StudySummary={id:string;code:string;title:string;status:StudyState;revision:number;ownerId:string;governorates:string[];candidates:number;updatedAt:string;version:number}
export type StudyWorkspace={studies:StudySummary[];sites:HubSite[];providers?:HubProvider[];members:StudyMember[];districts:StudySnapshot['districts'];permissions:{create:boolean;update:boolean;manage:boolean;delete:boolean};ownBrand:string}
export type StudySeed={nonce:string;siteIds:string[];governorates:string[]}
export const editableStudy=(status:StudyState)=>status==='DRAFT'||status==='IN_STUDY'
export function scopeCovers(actor:SessionUser,governorates:string[]){return governorates.length>0&&governorates.every(g=>siteInScope(actor,g))}
export const memberCovers=(member:StudyMember,governorates:string[])=>member.governorates===null||governorates.every(g=>member.governorates!.some(v=>memeGouvernorat(v,g)))
export const candidateEligible=(site:HubSite)=>site.origin==='PRIVATE'&&site.dataMode==='WORK'&&!site.archived&&site.kind!=='EXISTING_HUB'
export function defaultDecision(siteId:string):StudyInput['decisions'][number]{return {siteId,outcome:'TO_ASSESS',priority:null,reason:'',conditions:''}}
export function blankStudy(ownerId:string,governorates:string[]=[],siteIds:string[]=[]):StudyInput{return {title:'',objective:'',ownerId,referenceOn:tunisToday(),governorates:GOVERNORATES.filter(g=>governorates.some(v=>memeGouvernorat(v,g))),clienteles:['PARTICULIERS'],budgetTnd:null,horizon:'',candidateIds:siteIds,providerIds:[],checks:[],territorialEvidence:[],decisions:siteIds.map(defaultDecision),conclusion:''}}
export function finalizationIssues(input:StudyInput){const errors:string[]=[];if(!input.candidateIds.length)errors.push('Ajoutez au moins un candidat.');if(input.conclusion.length<20)errors.push('Rédigez une conclusion de vingt caractères au moins.');const retained=input.decisions.filter(d=>d.outcome==='RETAIN'||d.outcome==='CONDITIONAL');if(retained.some(d=>d.priority===null)||new Set(retained.map(d=>d.priority)).size!==retained.length)errors.push('Les implantations retenues exigent des priorités distinctes.');for(const d of input.decisions){if(d.outcome==='TO_ASSESS'||d.reason.length<10)errors.push('Chaque candidat exige une décision et sa justification.');if(d.outcome==='CONDITIONAL'&&d.conditions.length<10)errors.push('Précisez les conditions des implantations retenues sous réserves.');if(d.outcome==='RETAIN'&&input.checks.some(c=>c.blocking&&c.status==='OPEN'&&(!c.siteId||c.siteId===d.siteId)))errors.push('Un point bloquant reste ouvert : retenez ce candidat sous conditions ou résolvez le point.')}return [...new Set(errors)]}
export function studyAction(status:StudyState,action:string):StudyState|null{if(action==='BEGIN'&&status==='DRAFT')return 'IN_STUDY';if(action==='SUBMIT'&&editableStudy(status))return 'IN_REVIEW';if(action==='REQUEST_CHANGES'&&status==='IN_REVIEW')return 'IN_STUDY';if(action==='FINALIZE'&&status==='IN_REVIEW')return 'FINAL';if(action==='ARCHIVE'&&['DRAFT','IN_STUDY','FINAL'].includes(status))return 'ARCHIVED';return null}
export const PROGRAMME_SNAPSHOT=[...HUB_CORE_SERVICES]
