import {z} from 'zod'
import {observation,type Observation} from './contracts'
import {checkTemplateAnswers,type MissionTemplate} from './templates'
export const reportDraftInput=z.object({version:z.number().int().min(1),answers:z.array(observation).max(30)}).strict()
export const reportSubmitInput=z.object({version:z.number().int().min(1)}).strict()
export const reportReviewInput=z.object({version:z.number().int().min(1),decision:z.enum(['VALIDATED','CHANGES_REQUESTED']),reason:z.string().trim().max(300)}).strict().superRefine((v,c)=>{if(v.decision==='CHANGES_REQUESTED'&&!v.reason)c.addIssue({code:'custom',message:'Le motif de correction est obligatoire.'})})
export type ReportReview={decision:'VALIDATED'|'CHANGES_REQUESTED';reason:string;reviewedAt:string;reviewedBy:string;reviewerName:string;submissionEventId:string}
export type VisitReport={template:MissionTemplate;answers:Observation[];authorId:string;updatedAt:string;submittedAt:string|null;review?:ReportReview|null}
export function canReviewReport(permissions:readonly string[],campaignRole:string|null){return permissions.includes('read')&&permissions.includes('update')&&(permissions.includes('manage')||campaignRole==='MANAGER'||campaignRole==='REVIEWER')}
export function answersChanged(before:Observation[],after:Observation[]){
 const fingerprint=(answers:Observation[])=>JSON.stringify(answers.map(a=>({id:a.questionId,kind:a.result.kind,value:'value' in a.result?a.result.value:null,comment:a.comment.trim()})).sort((a,b)=>a.id.localeCompare(b.id)))
 return fingerprint(before)!==fingerprint(after)
}
export function checkReportAnswers(template:MissionTemplate,answers:unknown,complete:boolean){
 return checkTemplateAnswers(complete?template:{...template,questions:template.questions.map(q=>({...q,required:false}))},answers)
}
