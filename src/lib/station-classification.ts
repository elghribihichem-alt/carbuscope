import {z} from 'zod'
export const CLASSIFICATION_CRITERIA=[['terrain','Contrôle et conformité terrain'],['experience','Expérience client'],['services','Qualité et diversité des services'],['potential','Potentiel commercial']] as const
export const classificationConfigSchema=z.object({weights:z.object({terrain:z.number().int().min(0).max(100),experience:z.number().int().min(0).max(100),services:z.number().int().min(0).max(100),potential:z.number().int().min(0).max(100)}).strict(),thresholds:z.object({A:z.number().int().min(1).max(100),B:z.number().int().min(1).max(99),C:z.number().int().min(1).max(98)}).strict()}).strict().refine(c=>Object.values(c.weights).reduce((a,b)=>a+b,0)===100&&c.thresholds.A>c.thresholds.B&&c.thresholds.B>c.thresholds.C,'Poids : total 100 %. Seuils : A > B > C > 0.')
export type ClassificationConfig=z.infer<typeof classificationConfigSchema>
export const DEFAULT_CLASSIFICATION:ClassificationConfig={weights:{terrain:35,experience:25,services:20,potential:20},thresholds:{A:80,B:65,C:50}}
export const assessmentSchema=z.object({scores:z.object({terrain:z.number().min(0).max(100),experience:z.number().min(0).max(100),services:z.number().min(0).max(100),potential:z.number().min(0).max(100)}).strict(),evidence:z.string().trim().min(12).max(2000),observedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s&&s<=new Date().toISOString().slice(0,10)},'Date de constat invalide ou future.')}).strict()
export type Assessment=z.infer<typeof assessmentSchema>
export type StationClassification={category:'A'|'B'|'C'|'D';score:number;assessedAt:string;assessedBy:string;configVersion:number}
export function classify(assessment:Assessment,config:ClassificationConfig):{category:StationClassification['category'];score:number}{
 const score=Math.round(CLASSIFICATION_CRITERIA.reduce((sum,[key])=>sum+assessment.scores[key]*config.weights[key]/100,0)*10)/10
 return {score,category:score>=config.thresholds.A?'A':score>=config.thresholds.B?'B':score>=config.thresholds.C?'C':'D'}
}
