import type {MediaSimulation,Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {type MediaCtx} from './permissions'
import {urbanSelection} from './urban-park'
import {loadUrbanPark} from './urban-reference'
import {URBAN_DEMO} from './urban-demo'
import {URBAN_SCENARIO_KIND,type UrbanScenarioDTO,type UrbanScenarioInput,urbanBudgetInput} from './urban-scenario'
export const scenarioWhere=(actor:SessionUser)=>({tenantId:actor.tenantId!,brandSlug:actor.brandSlug!,params:{path:['kind'],equals:URBAN_SCENARIO_KIND}})
export function scenarioDto(row:MediaSimulation):UrbanScenarioDTO{
 const meta=row.params as {objective?:string;dataset?:string;author?:string;budgets?:unknown[]},selection=Array.isArray(row.selections)?row.selections:[]
 return {budgets:Array.isArray(meta.budgets)?meta.budgets.flatMap(b=>{const parsed=urbanBudgetInput.safeParse(b);return parsed.success?[parsed.data]:[]}):[],id:row.id,name:row.name,objective:meta.objective??'',dataset:meta.dataset==='demo'?'demo':'reference',dateStart:row.dateStart?.toISOString().slice(0,10)??null,dateEnd:row.dateEnd?.toISOString().slice(0,10)??null,faceIds:selection.flatMap(s=>s&&typeof s==='object'&&!Array.isArray(s)&&typeof s.faceId==='string'?[s.faceId]:[]),author:meta.author??'Utilisateur de l’enseigne',status:'BROUILLON',version:row.updatedAt.toISOString(),createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString()}
}
export async function scenarioFacesValid(ctx:MediaCtx,input:UrbanScenarioInput){
 const rows=input.dataset==='demo'?URBAN_DEMO:await loadUrbanPark(ctx)
 return urbanSelection(rows,input.faceIds).length===input.faceIds.length
}
export async function saveUrbanScenario(actor:SessionUser,input:UrbanScenarioInput,current?:MediaSimulation){
 return db.$transaction(async tx=>{
  const selections=input.faceIds.map(faceId=>({faceId})),params={kind:URBAN_SCENARIO_KIND,dataset:input.dataset,objective:input.objective,budgets:input.budgets??[],author:current?(current.params as {author?:string}).author??actor.name:actor.name}
  const data={name:input.name,dateStart:input.dateStart?new Date(input.dateStart+'T00:00:00Z'):null,dateEnd:input.dateEnd?new Date(input.dateEnd+'T00:00:00Z'):null,selections,params}
  let saved:MediaSimulation
  if(current){const nextTime=new Date(Math.max(Date.now(),current.updatedAt.getTime()+1));const change=await tx.mediaSimulation.updateMany({where:{...scenarioWhere(actor),id:current.id,updatedAt:current.updatedAt,status:'BROUILLON'},data:{...data,updatedAt:nextTime}});if(change.count!==1)throw Error('SCENARIO_CONFLICT');saved=await tx.mediaSimulation.findFirstOrThrow({where:{...scenarioWhere(actor),id:current.id}})}
  else saved=await tx.mediaSimulation.create({data:{...data,tenantId:actor.tenantId!,brandSlug:actor.brandSlug!,authorEmail:actor.email,status:'BROUILLON',currentStep:1}})
  await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:'URBAN_SCENARIO',entityId:saved.id,action:current?'UPDATE':'CREATE',before:current?scenarioDto(current) as unknown as Prisma.InputJsonValue:{},after:scenarioDto(saved) as unknown as Prisma.InputJsonValue}})
  return scenarioDto(saved)
 })
}
