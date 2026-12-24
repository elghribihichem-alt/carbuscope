import {Prisma,type PrismaClient} from '@prisma/client'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {allows} from '@/lib/tenant/matrix-policy'
import {resolveMatrixAccess,stationInScope} from '@/lib/tenant/matrix'
import {serializeStation} from '@/lib/serialize'
import {CALCULATION_CONTRACT,scenarioDocumentSchema,scenarioInputSchema,type ScenarioDocument,type ScenarioInput,type CalculationReference} from './contract'
import {CalculationContractError,requireScenarioAccess,requireExpectedVersion,nextScenarioState,type ScenarioAction} from './rules'
import {canonicalJson,executeCalculation,currentRun,buildFinalSnapshot,readFrozenCalculation} from './engine.server'
import {calculationMethod} from './methods.server'
import {calculationContext,resolveCalculationInput,currentDocumentScope,contextReferences,SCENARIO_ENTITY,type CalculationContext} from './context.server'
type Tx=Prisma.TransactionClient
const json=(v:unknown)=>JSON.parse(canonicalJson(v)) as Prisma.InputJsonValue
export const signature=(v:unknown)=>canonicalJson(v)
export async function currentCalculationActor(tx:Tx,actor:SessionUser){const matrix=await resolveMatrixAccess(tx as unknown as PrismaClient,actor);if(!actor.tenantId||!matrix||matrix.revision!==actor.matrix?.revision||!allows(matrix,'calculations'))throw new CalculationContractError('FORBIDDEN','Vos droits ont changé. Actualisez votre session.');return {...actor,matrix}}
async function rowDocument(tx:Pick<Tx,'tenantCatalogValue'>,actor:SessionUser,id:string){const row=await tx.tenantCatalogValue.findFirst({where:{tenantId:actor.tenantId!,entityType:SCENARIO_ENTITY,entityId:id}});if(!row)throw new CalculationContractError('NOT_FOUND','Scénario introuvable dans votre enseigne.');const parsed=scenarioDocumentSchema.safeParse(row.values);if(!parsed.success||parsed.data.id!==id||parsed.data.tenantId!==actor.tenantId||parsed.data.version!==row.version)throw new CalculationContractError('INVALID_SNAPSHOT','Document de scénario incohérent ; examen administratif requis.');return {row,doc:parsed.data}}
async function checkTarget(tx:Tx,actor:SessionUser,input:ScenarioInput,ctx:CalculationContext){const target=input.context.target;if(target?.kind!=='STATION')return;const cached=ctx.rows.find(s=>s.id===target.id);if(!cached)throw new CalculationContractError('FORBIDDEN','Station hors périmètre.');const [base,override]=await Promise.all([tx.station.findUnique({where:{id:target.id},select:{id:true,brandId:true,gouvernorat:true,governorateCode:true,delegationCode:true,updatedAt:true}}),tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId!,entityType:'STATION',entityId:target.id}}})]),values=override?.values as {brandId?:string;gouvernorat?:string;governorateCode?:string|null;delegationCode?:string|null}|null;if(!base&&override?.kind!=='PRIVATE')throw new CalculationContractError('REFERENCE','Station de référence indisponible.');const actual={brandId:values?.brandId??base?.brandId??null,gouvernorat:values?.gouvernorat??base?.gouvernorat??'',...(values?.governorateCode?{governorateCode:values.governorateCode,delegationCode:values.delegationCode??null}:values?.gouvernorat?{}:{governorateCode:base?.governorateCode??null,delegationCode:base?.delegationCode??null})};if(!stationInScope(actor.matrix,actual,actor.tenantId))throw new CalculationContractError('FORBIDDEN','La station a quitté votre périmètre.');const version=(base?.updatedAt??override!.updatedAt).toISOString()+':'+(override?.version??0);if(serializeStation(cached).editVersion!==version)throw new CalculationContractError('VERSION_CONFLICT','La référence station a changé. Rechargez les références avant de poursuivre.')}
export async function resolvedReferences(tx:Tx,actor:SessionUser,input:ScenarioInput,ctx:CalculationContext,at:string){
 await checkTarget(tx,actor,input,ctx)
 const refs=await contextReferences(actor,input,ctx,tx,at)
 for(const id of input.referenceIds.filter(id=>id.startsWith('scenario:'))){if(input.tool!=='STATION_ECONOMY'||!id.endsWith(':litresDay'))throw new CalculationContractError('REFERENCE','Seul un volume simulé de Trafic peut alimenter Économie de station.');const sourceId=id.slice(9,-10),{doc}=await rowDocument(tx,actor,sourceId);currentDocumentScope(actor,doc,ctx);await checkTarget(tx,actor,doc.input,ctx);if(doc.input.tool!=='TRAFFIC'||doc.state==='ARCHIVED')throw new CalculationContractError('REFERENCE','Scénario de trafic source indisponible.')
  if(signature(doc.input.context.target)!==signature(input.context.target)||signature(doc.input.context.governorates.map(g=>g.id))!==signature(input.context.governorates.map(g=>g.id))||signature(doc.input.context.period)!==signature(input.context.period))throw new CalculationContractError('CONTEXT','Le volume source et l’étude économique doivent partager la cible, le territoire et la période.')
  const run=doc.state==='FINAL'?readFrozenCalculation(doc):doc.run
  if(!run)throw new CalculationContractError('REFERENCE','Calculez le scénario source avant d’importer son volume.')
  if(doc.state==='DRAFT'){const sourceRefs=await contextReferences(actor,doc.input,ctx,tx,at);if(!currentRun(run,doc.input,sourceRefs))throw new CalculationContractError('STALE_RESULT','Le trafic source est à recalculer avant import.')}
  const volume=run.output.metrics.find(m=>m.key==='litresDay')?.quantity;if(!volume||volume.state!=='KNOWN')throw new CalculationContractError('MISSING_VALUE','Le volume en litres du scénario source est inconnu.')
  refs.push({id,key:'volumeDay',revision:doc.version+':'+run.inputHash,quantity:volume,population:'Volume journalier simulé du scénario '+doc.input.title+' ; compatibilité avec les jours d’activité à vérifier.',source:{label:('Simulation interne · '+doc.input.title+' · révision '+doc.revision).slice(0,300),nature:'ESTIMATED',observedOn:null,deliveredOn:null,readAt:at}})
 }
 return refs
}
async function audit(tx:Tx,actor:SessionUser,id:string,action:string,before:unknown,after:unknown){await tx.tenantDataAudit.create({data:{tenantId:actor.tenantId!,actorId:actor.id,actorName:actor.name,entityType:SCENARIO_ENTITY,entityId:id,action,before:json(before),after:json(after)}})}
async function persist(tx:Tx,actor:SessionUser,doc:ScenarioDocument,before:ScenarioDocument|null,action:string){doc=scenarioDocumentSchema.parse(doc);if(before){const result=await tx.tenantCatalogValue.updateMany({where:{tenantId:actor.tenantId!,entityType:SCENARIO_ENTITY,entityId:doc.id,version:before.version},data:{values:json(doc),version:doc.version}});if(result.count!==1)throw new CalculationContractError('VERSION_CONFLICT','Le scénario a été modifié par une autre demande.')}else await tx.tenantCatalogValue.create({data:{tenantId:actor.tenantId!,entityType:SCENARIO_ENTITY,entityId:doc.id,kind:'PRIVATE',values:json(doc),version:doc.version}});await audit(tx,actor,doc.id,action,before??{},doc);return doc}
export type Mutation={action:'CREATE'|'UPDATE'|'CALCULATE'|'FINALIZE'|'ARCHIVE'|'RESTORE'|'REVISE'|'DUPLICATE';id?:string;version?:number;requestId?:string;input?:unknown}
export async function mutateCalculation(actor:SessionUser,request:Mutation){
 const ctx=await calculationContext(actor)
 try{return await platformDb.$transaction(async tx=>{
  const current=await currentCalculationActor(tx,actor),at=new Date().toISOString(),action=request.action
  if(action==='CREATE'){
   const id=request.requestId!,{input,scope}=await resolveCalculationInput(current,request.input,ctx);requireScenarioAccess(current,'CREATE',{tenantId:current.tenantId!,scope});calculationMethod(input);await resolvedReferences(tx,current,input,ctx,at)
   const existing=await tx.tenantCatalogValue.findFirst({where:{tenantId:current.tenantId!,entityType:SCENARIO_ENTITY,entityId:id}})
   if(existing){const {doc}=await rowDocument(tx,current,id);currentDocumentScope(current,doc,ctx);if(doc.authorId===current.id&&signature(doc.input)===signature(input))return {doc,replayed:true};throw new CalculationContractError('VERSION_CONFLICT','Cette demande de création correspond déjà à un autre contenu.')}
   const doc:ScenarioDocument={contract:CALCULATION_CONTRACT,id,familyId:id,parentId:null,revision:1,version:1,tenantId:current.tenantId!,authorId:current.id,authorName:current.name,createdAt:at,updatedAt:at,state:'DRAFT',archivedFrom:null,finalizedAt:null,scope,input,run:null};return {doc:await persist(tx,current,doc,null,'CREATE')}
  }
  const {doc}=await rowDocument(tx,current,request.id!);currentDocumentScope(current,doc,ctx);requireExpectedVersion(doc.version,request.version!);requireScenarioAccess(current,action as ScenarioAction,doc)
  const transition=nextScenarioState(doc.state,doc.archivedFrom,action),next:ScenarioDocument={...doc,...transition,version:doc.version+1,updatedAt:at} as ScenarioDocument;delete (next as ScenarioDocument&{createsDocument?:boolean}).createsDocument
  if(transition.createsDocument){
   const id=request.requestId!,{input,scope}=await resolveCalculationInput(current,doc.input,ctx);requireScenarioAccess(current,'CREATE',{tenantId:current.tenantId!,scope});await resolvedReferences(tx,current,input,ctx,at)
   const existing=await tx.tenantCatalogValue.findFirst({where:{tenantId:current.tenantId!,entityType:SCENARIO_ENTITY,entityId:id}});if(existing){const previous=(await rowDocument(tx,current,id)).doc;currentDocumentScope(current,previous,ctx);if(previous.authorId===current.id&&previous.parentId===doc.id&&previous.familyId===(action==='REVISE'?doc.familyId:id))return {doc:previous,replayed:true};throw new CalculationContractError('VERSION_CONFLICT','Identifiant de nouvelle version déjà utilisé.')}
   const familyId=action==='REVISE'?doc.familyId:id,family=action==='REVISE'?await tx.tenantCatalogValue.findMany({where:{tenantId:current.tenantId!,entityType:SCENARIO_ENTITY,values:{path:['familyId'],equals:familyId}},select:{values:true}}):[],revision=action==='REVISE'?Math.max(doc.revision,...family.map(r=>Number((r.values as {revision?:number}).revision)||0))+1:1
   const copy:ScenarioDocument={...doc,id,familyId,parentId:doc.id,revision,version:1,input:{...input,title:(input.title+(action==='REVISE'?' · nouvelle révision':' · copie')).slice(0,180)},scope,authorId:current.id,authorName:current.name,createdAt:at,updatedAt:at,state:'DRAFT',archivedFrom:null,finalizedAt:null,run:null};return {doc:await persist(tx,current,copy,null,action)}
  }
  if(action==='UPDATE'){
   const {input,scope}=await resolveCalculationInput(current,request.input,ctx);requireScenarioAccess(current,'UPDATE',{tenantId:current.tenantId!,scope});calculationMethod(input);await resolvedReferences(tx,current,input,ctx,at);next.input=input;next.scope=scope;next.run=doc.run&&signature(doc.input)===signature(input)?doc.run:null
  }else if(action==='CALCULATE'||action==='FINALIZE'){
   const refs=await resolvedReferences(tx,current,doc.input,ctx,at),method=calculationMethod(doc.input);next.run=action==='CALCULATE'?executeCalculation(doc.input,refs,method,at):buildFinalSnapshot(doc,refs,method,at);if(action==='FINALIZE')next.finalizedAt=at
  }
  return {doc:await persist(tx,current,next,doc,action)}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000})}catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2034','P2002'].includes(String(e.code)))throw new CalculationContractError('VERSION_CONFLICT','Conflit entre demandes. Actualisez puis réessayez.');throw e}
}
export async function readCalculation(actor:SessionUser,id:string,action:'READ'|'EXPORT'='READ'){
 const ctx=await calculationContext(actor),{doc}=await rowDocument(platformDb,actor,id);currentDocumentScope(actor,doc,ctx);requireScenarioAccess(actor,action,doc)
 if(doc.state==='FINAL'||doc.archivedFrom==='FINAL')readFrozenCalculation(doc)
 let references:CalculationReference[]=doc.run?.references??[],referenceError:string|null=null,upToDate=doc.state==='FINAL'||doc.archivedFrom==='FINAL'
 if(doc.state==='DRAFT'){try{references=await platformDb.$transaction(tx=>resolvedReferences(tx,actor,doc.input,ctx,new Date().toISOString()));upToDate=currentRun(doc.run,doc.input,references)}catch(e){if(!(e instanceof CalculationContractError)||e.code==='FORBIDDEN')throw e;referenceError=e instanceof Error?e.message:'Référence indisponible.';upToDate=false}}
 const history=await platformDb.tenantDataAudit.findMany({where:{tenantId:actor.tenantId!,entityType:SCENARIO_ENTITY,entityId:id},select:{action:true,actorName:true,createdAt:true},orderBy:{createdAt:'desc'},take:30})
 return {doc,references,upToDate,referenceError,history:history.map(h=>({...h,createdAt:h.createdAt.toISOString()}))}
}
export async function listCalculations(actor:SessionUser,params:{tool?:string;state?:string;q?:string}={}){
 const ctx=await calculationContext(actor),rows=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId!,entityType:SCENARIO_ENTITY,...(params.tool&&params.tool!=='all'?{AND:[{values:{path:['input','tool'],equals:params.tool}},...(params.state&&params.state!=='all'?[{values:{path:['state'],equals:params.state}}]:[])]}:params.state&&params.state!=='all'?{values:{path:['state'],equals:params.state}}:{})},orderBy:[{updatedAt:'desc'},{entityId:'asc'}],take:1001})
 if(rows.length>1000)throw new CalculationContractError('TOO_MANY','Plus de mille scénarios : sélectionnez un outil et un état pour réduire la liste.')
 const scenarios:ReturnType<typeof summary>[]=[];let unavailable=0
 for(const row of rows){const parsed=scenarioDocumentSchema.safeParse(row.values);if(!parsed.success||parsed.data.version!==row.version||parsed.data.id!==row.entityId||parsed.data.tenantId!==row.tenantId){unavailable++;continue}const doc=parsed.data;try{currentDocumentScope(actor,doc,ctx)}catch(e){if(e instanceof CalculationContractError&&e.code==='FORBIDDEN')continue;throw e}if(params.q&&!doc.input.title.toLocaleLowerCase('fr').includes(params.q.toLocaleLowerCase('fr')))continue;scenarios.push(summary(doc))}
 return {scenarios,unavailable}
}
export function summary(doc:ScenarioDocument){return {id:doc.id,familyId:doc.familyId,parentId:doc.parentId,revision:doc.revision,version:doc.version,title:doc.input.title,tool:doc.input.tool,method:doc.input.method,state:doc.state,createdAt:doc.createdAt,updatedAt:doc.updatedAt,authorName:doc.authorName,context:doc.input.context,hasRun:Boolean(doc.run),metrics:doc.run?.output.metrics??[]}}
