import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {scenarioInputSchema,type ScenarioInput,type CalculationOutput} from './contract'
import {readCalculation,signature} from './repository.server'
import {executeCalculation} from './engine.server'
import {calculationMethod} from './methods.server'
import {METHOD_CATALOG,type ActiveTool} from './method-catalog'
import {CalculationContractError,requireExpectedVersion,requireScenarioAccess} from './rules'
export async function sensitivity(actor:SessionUser,request:{id:string;version:number;key:string;values:number[]}){
 const base=await readCalculation(actor,request.id);requireScenarioAccess(actor,'CALCULATE',base.doc);requireExpectedVersion(base.doc.version,request.version)
 if(!base.doc.run||!base.upToDate)throw new CalculationContractError('STALE_RESULT','Calculez le scénario avec ses références courantes avant d’étudier sa sensibilité.')
 const definition=METHOD_CATALOG[base.doc.input.tool as ActiveTool]?.parameters.find(p=>p.key===request.key);if(!definition||definition.choices)throw new CalculationContractError('PARAMETER','Sélectionnez un paramètre numérique prévu par la méthode.')
 const reference=base.references.find(r=>r.key===request.key),at=new Date().toISOString(),points:{value:number;output:CalculationOutput|null;error:string|null}[]=[]
 for(const value of request.values){const input=scenarioInputSchema.parse({...base.doc.input,hypotheses:[...base.doc.input.hypotheses.filter(h=>h.key!==request.key),{key:request.key,quantity:{state:'KNOWN',unit:definition.unit,value},justification:'Variation exploratoire du scénario '+base.doc.id,overridesReferenceId:reference?.id??null,proposedBySoftware:true}]});try{const run=executeCalculation(input,base.references,calculationMethod(input),at);points.push({value,output:run.output,error:null})}catch(e){if(!(e instanceof CalculationContractError))throw e;points.push({value,output:null,error:e.message})}}
 return {source:{id:base.doc.id,version:base.doc.version,revision:base.doc.revision,inputHash:base.doc.run.inputHash,state:base.doc.state},parameter:definition,points,calculatedAt:at,notice:'Une seule hypothèse varie. Les références et les autres paramètres du scénario source sont conservés. Aucun résultat source n’est réécrit.'}
}
export function comparisonCompatibility(inputs:ScenarioInput[]){const first=inputs[0];return {sameMethod:inputs.every(i=>i.tool===first.tool&&signature(i.method)===signature(first.method)),samePeriod:inputs.every(i=>signature(i.context.period)===signature(first.context.period)),sameTimeBasis:inputs.every(i=>i.context.timeBasis===first.context.timeBasis),sameTarget:inputs.every(i=>signature(i.context.target)===signature(first.context.target)&&signature(i.context.governorates.map(g=>g.id))===signature(first.context.governorates.map(g=>g.id)))}}
export async function compareCalculations(actor:SessionUser,ids:string[]){
 const records=await Promise.all(ids.map(id=>readCalculation(actor,id)))
 if(records.some(r=>!r.doc.run||!r.upToDate))throw new CalculationContractError('STALE_RESULT','Chaque scénario comparé doit posséder un résultat calculé et encore valable, ou un instantané finalisé.')
 const compatibility=comparisonCompatibility(records.map(r=>r.doc.input)),numericComparable=compatibility.sameMethod&&compatibility.samePeriod&&compatibility.sameTimeBasis
 return {compatibility,numericComparable,scenarios:records.map(r=>({id:r.doc.id,title:r.doc.input.title,revision:r.doc.revision,version:r.doc.version,state:r.doc.state,context:r.doc.input.context,method:r.doc.input.method,calculatedAt:r.doc.run!.calculatedAt,inputHash:r.doc.run!.inputHash,metrics:r.doc.run!.output.metrics,warnings:r.doc.run!.output.warnings,hypotheses:r.doc.input.hypotheses,references:r.doc.run!.references})),notice:numericComparable?'Les indicateurs partagent méthode, période et base de temps ; les différences de site et d’hypothèses restent à examiner.':'Périodes, méthodes ou bases de temps différentes : lecture côte à côte uniquement, sans classement ou différence numérique automatique.'}
}
/** Read current permissions again before non-persistent analyses. */
export async function freshAnalysisActor(actor:SessionUser){const {currentCalculationActor}=await import('./repository.server');return platformDb.$transaction(tx=>currentCalculationActor(tx,actor))}
