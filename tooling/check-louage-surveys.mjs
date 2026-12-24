import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const native=createRequire(import.meta.url),cache=new Map()
export function load(file){const full=path.resolve(file);if(cache.has(full))return cache.get(full);const unit={exports:{}};cache.set(full,unit.exports);const require=name=>{if(!name.startsWith('.')&&!name.startsWith('@/'))return native(name);const base=name.startsWith('@/')?path.resolve('src',name.slice(2)):path.resolve(path.dirname(full),name);return load(fs.existsSync(base)?base:base+'.ts')};new Function('exports','require',ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(unit.exports,require);return unit.exports}
const templates=load('src/lib/missions-v2/templates.ts'),surveys=load('src/lib/missions-v2/louage-surveys.ts'),contracts=load('src/lib/missions-v2/contracts.ts'),reports=load('src/lib/missions-v2/report-contract.ts')
export const stationValues={'survey.start':'2026-11-20T08:00','survey.end':'2026-11-20T10:00','survey.protocol':'Comptage continu à l’entrée, tickets de carburant pour les volumes connus.','station.entries':40,'station.fuelings':20,'station.distinct':30,'station.documented':10,'station.litres':800,'station.volumeSource':'RECEIPTS','station.access':'EASY','station.waiting':4}
export const driverValues={'survey.start':'2026-11-20T08:00','survey.end':'2026-11-20T10:00','survey.protocol':'Un questionnaire par chauffeur disponible ; lot dépouillé sans répétition.','drivers.batch':'LOT-TEST-1','drivers.sample':10,'usual.station':3,'usual.brand':2,'usual.other':3,'usual.variable':1,'usual.unknown':1,'reason.access':3,'reason.wait':1,'reason.service':2,'reason.habit':1,'reason.agreement':1,'reason.other':1,'reason.unknown':1,'frequency.daily':4,'frequency.weekly':4,'frequency.other':1,'frequency.unknown':1}
export const makeAnswers=(template,values)=>template.questions.flatMap(q=>Object.hasOwn(values,q.id)?[{questionId:q.id,result:{kind:q.kind,value:values[q.id]},comment:''}]:[])
const station=templates.findMissionTemplate(surveys.LOUAGE_STATION_FORM),driver=templates.findMissionTemplate(surveys.LOUAGE_DRIVER_FORM)
const published=templates.missionTemplates(),publishedIds=published.map(template=>template.id)
assert.equal(new Set(publishedIds).size,publishedIds.length,'Published form identifiers must be unique')
for(const id of ['cleanliness-services-v1',surveys.LOUAGE_STATION_FORM,surveys.LOUAGE_DRIVER_FORM])assert(publishedIds.includes(id),'Existing published form must remain available: '+id)
assert.equal(templates.findMissionTemplate('cleanliness-services-v1').questions.length,6)
assert(station.questions.length<=30&&driver.questions.length<=30)
const answers=makeAnswers(station,stationValues),driverAnswers=makeAnswers(driver,driverValues)
assert(templates.checkTemplateAnswers(station,answers).valid);assert(templates.checkTemplateAnswers(driver,driverAnswers).valid)
for(const patch of [{'station.entries':19},{'station.fuelings':9},{'station.distinct':41},{'station.distinct':0},{'station.entries':1.5},{'station.litres':-1},{'station.litres':0},{'station.volumeSource':'NONE'},{'survey.end':'2026-11-20T07:00'},{'survey.end':'2026-11-22T09:00'},{'survey.start':'2026-02-30T08:00'}])assert(!templates.checkTemplateAnswers(station,makeAnswers(station,{...stationValues,...patch})).valid,JSON.stringify(patch))
const missingLitres=answers.map(a=>a.questionId==='station.litres'?{...a,result:{kind:'NOT_OBSERVED'}}:a);assert(!templates.checkTemplateAnswers(station,missingLitres).valid)
const unknownVolumes=makeAnswers(station,{...stationValues,'station.documented':0,'station.volumeSource':'NONE'}).map(a=>a.questionId==='station.litres'?{...a,result:{kind:'NOT_OBSERVED'}}:a)
assert(templates.checkTemplateAnswers(station,unknownVolumes).valid)
for(const patch of [{'usual.station':4},{'reason.other':0},{'frequency.daily':5},{'drivers.sample':0},{'drivers.sample':1.5}])assert(!templates.checkTemplateAnswers(driver,makeAnswers(driver,{...driverValues,...patch})).valid)
assert(reports.checkReportAnswers(station,answers.slice(0,2),false).valid);assert(!reports.checkReportAnswers(station,answers.slice(0,2),true).valid)
assert.equal(surveys.surveyPeriodErrors(station.id,answers,'2026-11-21','2026-11-22').length,1)
assert.equal(surveys.surveyPeriodErrors(station.id,answers,'2026-11-20','2026-11-20','2026-11-20T09:00').length,1)
assert.equal(surveys.surveyPeriodErrors(station.id,answers,'2026-11-20','2026-11-20','2026-11-20T10:00').length,0)
const wholeDay=makeAnswers(station,{...stationValues,'survey.start':'2026-11-20T00:00','survey.end':'2026-11-21T00:00'})
assert(templates.checkTemplateAnswers(station,wholeDay).valid);assert.equal(surveys.surveyPeriodErrors(station.id,wholeDay,'2026-11-20','2026-11-20','2026-11-21T01:00').length,0)
assert.equal(surveys.surveyLocalNow(new Date('2026-11-20T09:00:00Z')),'2026-11-20T10:00')
export const reportFor=(template,answers,validated=true)=>({template,answers,authorId:'agent',updatedAt:'2026-11-20T10:10:00Z',submittedAt:'2026-11-20T10:15:00Z',review:validated?{decision:'VALIDATED',reviewedAt:'2026-11-20T11:00:00Z',reviewedBy:'manager',reviewerName:'Responsable',reason:'',submissionEventId:'submission'}:null})
const context={visitId:'visit',campaignId:'campaign',campaignTitle:'Campagne',stationId:'station'}
const summary=surveys.validatedLouageSurvey(reportFor(station,answers),context)
assert.equal(summary.conversionPercent,50);assert.equal(summary.meanDocumentedLitres,80);assert.equal(summary.volumeCoveragePercent,50);assert.equal(summary.documentedLitres,800)
assert.equal(surveys.validatedLouageSurvey(reportFor(station,answers,false),context),null)
assert.equal(surveys.validatedLouageSurvey({...reportFor(station,answers),answers:missingLitres},context),null)
assert.equal(surveys.validatedLouageSurvey({...reportFor(station,answers),submittedAt:'2026-11-20T07:00:00Z'},context),null)
assert.equal(surveys.validatedLouageSurvey(reportFor(station,unknownVolumes),context).meanDocumentedLitres,null)
const zero=makeAnswers(station,{...stationValues,'station.entries':0,'station.fuelings':0,'station.distinct':0,'station.documented':0,'station.litres':0,'station.volumeSource':'NONE'})
const zeroSummary=surveys.validatedLouageSurvey(reportFor(station,zero),context);assert.equal(zeroSummary.conversionPercent,null);assert.equal(zeroSummary.meanDocumentedLitres,null);assert.equal(zeroSummary.volumeCoveragePercent,null)
const driverSummary=surveys.validatedLouageSurvey(reportFor(driver,driverAnswers),context);assert.equal(driverSummary.sample,10);assert.equal(driverSummary.usual.station,3);assert.equal(driverSummary.documentedLitres,null)
const input=load('src/lib/missions-v2/answer-input.ts');assert.equal(input.answerFromInput(station.questions.find(q=>q.id==='station.entries'),'0').result.value,0);assert.equal(input.answerFromInput(station.questions[3],''),null);assert.equal(input.answerInputValue({questionId:'x',result:{kind:'NUMBER',value:0},comment:''}),'0')
assert.equal(input.answerFromInput(station.questions.find(q=>q.id==='survey.protocol'),'NOT_OBSERVED').result.kind,'TEXT')
assert(!contracts.observation.safeParse({questionId:'x',result:{kind:'NUMBER',value:Infinity},comment:''}).success)
const {surveyReadScope}=load('src/lib/missions-v2/survey-read-scope.ts'),actor={id:'agent',tenantId:'tenantA',matrix:{enabled:true,isOwner:false,disabledModules:[],permissions:{missions:['read']}}}
const scope=surveyReadScope(actor,'station');assert.equal(scope.tenantId,'tenantA');assert.equal(scope.status,'VALIDATED');assert.deepEqual(scope.campaign.members.some.role.in,['MANAGER','REVIEWER']);assert.equal(scope.campaign.members.some.userId,'agent')
assert.deepEqual(surveyReadScope({...actor,matrix:{...actor.matrix,permissions:{missions:['read','manage']}}},'station'),{tenantId:'tenantA',stationId:'station',status:'VALIDATED'})
console.log(JSON.stringify({checks:'Two versioned built-ins and unchanged legacy form; numeric/date/string types; coherent counts and sample partitions; partial drafts; campaign/future periods; approved observations only; correct documented-volume denominator; zero denominators and unknowns; private report visibility',stationQuestions:station.questions.length,driverQuestions:driver.questions.length}))
