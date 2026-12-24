import {z} from 'zod'

// Domain contract only. Legacy APIs deliberately retain their historical scales.
export const MISSION_POLICY={ratingMin:1,ratingMax:10,commentMax:300,maxPhotos:10,maxVideoSeconds:30,maxAudioSeconds:60} as const
export const campaignStatus=z.enum(['DRAFT','LAUNCHED','CLOSED','CANCELLED','ARCHIVED'])
export const visitStatus=z.enum(['UNASSIGNED','ASSIGNED','IN_PROGRESS','SUBMITTED','CHANGES_REQUESTED','VALIDATED','NOT_COMPLETED','CANCELLED'])
export const nonCompletionReason=z.enum(['INACCESSIBLE','REFUSED_ON_SITE','SAFETY','WRONG_LOCATION','TECHNICAL','OTHER'])
const id=z.string().trim().min(1).max(150)
export const campaignDraft=z.object({title:z.string().trim().min(3).max(140),instructions:z.string().trim().max(2000),templateVersionId:id,visits:z.array(z.object({stationId:id,assigneeId:id.nullable(),coordinatorId:id.nullable()}).strict()).min(1).max(2000)}).strict().superRefine((v,c)=>{if(new Set(v.visits.map(t=>t.stationId)).size!==v.visits.length)c.addIssue({code:'custom',message:'Une seule visite par station dans ce lot. Les contre-visites sont distinctes.'})})
export const nonCompletion=z.object({reason:nonCompletionReason,comment:z.string().trim().max(MISSION_POLICY.commentMax)}).strict().superRefine((v,c)=>{if(v.reason==='OTHER'&&!v.comment)c.addIssue({code:'custom',message:'Précisez le motif Autre.'})})
export const observation=z.object({questionId:id,result:z.discriminatedUnion('kind',[
 z.object({kind:z.literal('RATING'),value:z.number().int().min(1).max(10)}).strict(),
 z.object({kind:z.literal('CHOICE'),value:id}).strict(),
 z.object({kind:z.literal('NUMBER'),value:z.number().finite().min(0).max(10000000)}).strict(),
 z.object({kind:z.literal('TEXT'),value:z.string().trim().min(1).max(300)}).strict(),
 z.object({kind:z.literal('DATETIME'),value:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).refine(value=>{const date=new Date(value+':00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,16)===value},'Date et heure invalides.')}).strict(),
 z.object({kind:z.literal('NOT_OBSERVED')}).strict(),
 z.object({kind:z.literal('NOT_APPLICABLE')}).strict(),
]),comment:z.string().trim().max(MISSION_POLICY.commentMax)}).strict()
export type Observation=z.infer<typeof observation>
export type QuestionRule={id:string;kind:'RATING'|'CHOICE'|'NUMBER'|'TEXT'|'DATETIME';required:boolean;choices?:readonly string[];allowNotObserved?:boolean;allowNotApplicable?:boolean;min?:number;max?:number;integer?:boolean;unit?:string}
/** Presence of an answer is distinct from an actual observation. No implicit zero. */
export function validateAnswers(questions:readonly QuestionRule[],answers:readonly Observation[]):string[]{
 const errors:string[]=[],seen=new Set<string>()
 for(const raw of answers){const p=observation.safeParse(raw);if(!p.success){errors.push('Réponse invalide.');continue}const a=p.data,q=questions.find(q=>q.id===a.questionId);if(!q||seen.has(a.questionId)){errors.push('Question inconnue ou réponse en double.');continue}seen.add(a.questionId)
 const r=a.result;if(r.kind==='NOT_OBSERVED'){if(!q.allowNotObserved)errors.push('Observation requise : '+q.id)}else if(r.kind==='NOT_APPLICABLE'){if(!q.allowNotApplicable)errors.push('Question applicable : '+q.id)}else if(r.kind!==q.kind||r.kind==='CHOICE'&&!q.choices?.includes(r.value))errors.push('Choix invalide : '+q.id)
 if(r.kind==='NUMBER'&&q.kind==='NUMBER'&&((q.integer&&!Number.isInteger(r.value))||r.value<(q.min??0)||r.value>(q.max??10000000)))errors.push('Valeur hors limites ou entier requis : '+q.id)
 }
 for(const q of questions)if(q.required&&!seen.has(q.id))errors.push('Réponse obligatoire : '+q.id)
 return errors
}
/** Tenant ownership is never derived from the observed station brand. */
export function assertMissionScope(actorTenantId:string|null,resourceTenantId:string){if(!actorTenantId||actorTenantId!==resourceTenantId)throw Error('MISSION_SCOPE_DENIED')}
export function assertAssignedActor(actorId:string,assigneeId:string|null){if(!assigneeId||actorId!==assigneeId)throw Error('MISSION_ASSIGNMENT_DENIED')}
export function canLaunchDraft(draft:z.infer<typeof campaignDraft>){return draft.visits.every(v=>v.assigneeId!==null)}
export type VisitStatus=z.infer<typeof visitStatus>
const transitions:Record<VisitStatus,readonly VisitStatus[]>={UNASSIGNED:['ASSIGNED','CANCELLED'],ASSIGNED:['UNASSIGNED','IN_PROGRESS','NOT_COMPLETED','CANCELLED'],IN_PROGRESS:['SUBMITTED','NOT_COMPLETED','CANCELLED'],SUBMITTED:['VALIDATED','CHANGES_REQUESTED'],CHANGES_REQUESTED:['SUBMITTED','NOT_COMPLETED','CANCELLED'],VALIDATED:[],NOT_COMPLETED:[],CANCELLED:[]}
export function assertVisitTransition(from:VisitStatus,to:VisitStatus){if(!transitions[from].includes(to))throw Error('MISSION_TRANSITION_DENIED')}
/** Workflow guard only; the server must also enforce tenant, assignment and Matrice capability. */
export function assertVisitAction(from:VisitStatus,to:VisitStatus,capabilities:readonly ('execute'|'validate'|'assign'|'cancel')[]){assertVisitTransition(from,to);const permission=to==='VALIDATED'||to==='CHANGES_REQUESTED'?'validate':to==='CANCELLED'?'cancel':to==='ASSIGNED'||to==='UNASSIGNED'?'assign':'execute';if(!capabilities.includes(permission))throw Error('MISSION_CAPABILITY_DENIED')}
