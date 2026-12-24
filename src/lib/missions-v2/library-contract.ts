import {z} from 'zod'
const text=z.string().trim().min(1).max(140)
export const libraryKind=z.enum(['teams','agents','forms'])
export type LibraryKind=z.infer<typeof libraryKind>
export const teamInput=z.object({name:text,description:z.string().trim().max(300),leaderId:z.string().max(150).nullable(),memberIds:z.array(z.string().min(1).max(150)).max(200),territory:z.string().trim().max(300)}).strict().refine(v=>new Set(v.memberIds).size===v.memberIds.length,{message:'Membres en double.'})
export const agentInput=z.object({userId:z.string().min(1).max(150),function:z.enum(['AGENT','COORDINATOR','MANAGER']),territory:z.string().trim().max(300),available:z.boolean()}).strict()
export const questionInput=z.object({id:z.string().regex(/^[a-zA-Z0-9._-]+$/).max(100),label:text,kind:z.enum(['RATING','CHOICE']),theme:z.enum(['CLEANLINESS','SERVICES','WELCOME','WAITING']),required:z.boolean(),help:z.string().trim().max(300),choices:z.array(z.string().trim().min(1).max(100)).min(2).max(12).optional(),allowNotObserved:z.boolean(),allowNotApplicable:z.boolean()}).strict().superRefine((v,c)=>{if(v.kind==='CHOICE'&&(!v.choices||new Set(v.choices).size!==v.choices.length))c.addIssue({code:'custom',message:'Choix distincts requis.'});if(v.kind==='RATING'&&v.choices)c.addIssue({code:'custom',message:'Une note ne contient pas de choix.'})})
export const formInput=z.object({name:text,description:z.string().trim().max(500),questions:z.array(questionInput).min(1).max(30)}).strict().refine(v=>new Set(v.questions.map(q=>q.id)).size===v.questions.length,{message:'Identifiants de questions en double.'})
export type TeamInput=z.infer<typeof teamInput>
export type AgentInput=z.infer<typeof agentInput>
export type FormInput=z.infer<typeof formInput>
