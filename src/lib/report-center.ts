import {z} from 'zod'
import type {ReportVisuals} from './report-visuals'
export const REPORT_CENTER_KIND = 'REPORT_CENTER_V1'
export const REPORT_TEMPLATES={NETWORK:'Mon réseau',COMPETITION:'Concurrence',WATCH:'Mouvements du marché'} as const
export const REPORT_AIDES={NETWORK:'Présence, classes, situations, états et fiches à compléter de votre enseigne.',COMPETITION:'Constats, trous du réseau, rang par axe et stations les plus entourées.',WATCH:'Ouvertures, fermetures, travaux et reprises constatés sur la période choisie.'} as const
export const REPORT_STATES={INITIAL:'Initial',DRAFT:'Brouillon',FINAL:'Finalisé',ARCHIVED:'Archivé'} as const
export type ReportState=keyof typeof REPORT_STATES
export const reportDefinition=z.object({template:z.enum(['NETWORK','COMPETITION','WATCH']),scope:z.enum(['own','all','competitors']),district:z.string().max(80),governorate:z.string().max(100),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict().superRefine((v,c)=>{const from=Date.parse(v.from),to=Date.parse(v.to);if(!Number.isFinite(from)||!Number.isFinite(to)||new Date(from).toISOString().slice(0,10)!==v.from||new Date(to).toISOString().slice(0,10)!==v.to||from>to||to-from>366*864e5)c.addIssue({code:'custom',message:'Choisissez une période valide, de 366 jours au maximum.'})})
export type ReportDefinition=z.infer<typeof reportDefinition>
/** Le réseau étudié découle du rapport : le sien pour « Mon réseau », tous pour « Concurrence ». Seuls les mouvements du marché laissent le choix. */
export const normaliserDefinition=(d:ReportDefinition):ReportDefinition=>({...d,scope:d.template==='NETWORK'?'own':d.template==='COMPETITION'?'all':d.scope})
export type ReportSection={title:string;columns:string[];rows:(string|number)[][]}
export type ReportSnapshot={at:string;tenantName:string;period:string;territory:string;source:string;notes:string[];stationIds:string[];sections:ReportSection[];visuals?:ReportVisuals}
export type CenterReport={id:string;title:string;definition:ReportDefinition;state:ReportState;version:number;authorId:string;author:string;createdAt:string;updatedAt:string;parentId:string|null;scopeSignature:string;snapshot:ReportSnapshot;hash:string;finalizedAt?:string}
export type ReportPlan={id:string;name:string;definition:ReportDefinition;frequency:'WEEKLY'|'MONTHLY';createdAt:string;author:string;execution:'NOT_CONNECTED'}
export const sourceModule=(template:ReportDefinition['template'])=>template==='WATCH'?'watch':template==='COMPETITION'?'competition':'stations'
export function reportTransition(state:ReportState,action:string):ReportState|null{
 if(state==='INITIAL'&&action==='draft')return 'DRAFT'
 if(state==='DRAFT'&&action==='finalize')return 'FINAL'
 if(state==='FINAL'&&action==='archive')return 'ARCHIVED'
 if(['INITIAL','DRAFT'].includes(state)&&['refresh','update'].includes(action))return state
 return null
}
export const signature=(scope:unknown)=>JSON.stringify(scope??{type:'ALL',gouvernorats:[]})
