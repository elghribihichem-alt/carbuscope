import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const nativeRequire=createRequire(import.meta.url),cache=new Map()
const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}
function load(file){
 const full=path.resolve(file);if(cache.has(full))return cache.get(full)
 if(full.endsWith('.json'))return JSON.parse(fs.readFileSync(full,'utf8'))
 const unit={exports:{}};cache.set(full,unit.exports)
 const require=specifier=>{if(!specifier.startsWith('.')&&!specifier.startsWith('@/'))return nativeRequire(specifier);const base=specifier.startsWith('@/')?path.resolve('src',specifier.slice(2)):path.resolve(path.dirname(full),specifier);return load(fs.existsSync(base)?base:base+'.ts')}
 new Function('exports','require',ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(unit.exports,require)
 return unit.exports
}
const {buildNetworkSchedule,defaultNetworkState}=load('src/lib/louage-network.ts'),{demoLouageLines}=load('src/lib/louages.ts')
const {stationDiagnostics,LOUAGE_SURVEY_GUIDES}=load('src/lib/louage-diagnostic.ts')
const line={...demoLouageLines()[0],fleet:2,outward:2,inward:2,geometry:null,distanceKind:'HYPOTHESIS'},schedule=buildNetworkSchedule([line],defaultNetworkState())
const fixture={id:'near',lat:35,lng:10,name:'Near',code:'TN1',brandSlug:'agil',status:'UNKNOWN',traffic:0,services:[],source:{provider:'Livraison utilisateur',deliveryDate:'2026-11-21',fieldVerified:false,unknownFields:['status','traffic','services']}}
const hits=[{stationId:'near',lineId:line.id,distanceMetres:500,fraction:.5},{stationId:'near',lineId:line.id,distanceMetres:300,fraction:.5}]
const rows=stationDiagnostics([fixture,{...fixture,id:'outside'},{...fixture,id:'invalid',lat:0}],schedule,hits,true)
assert.equal(rows[0].vehicles,2);assert.equal(rows[0].passages,8);assert.equal(rows[0].lines.length,1);assert.equal(rows[0].distanceMetres,300)
assert.equal(rows[0].potentialScore,null);assert.equal(rows[0].captureScore,null);assert.equal(Object.hasOwn(rows[0],'litres'),false)
assert(rows[0].missing.some(text=>text.includes('Trafic routier non renseigné')));assert(!rows[0].documented.some(text=>text.includes('État déclaré')))
assert.equal(rows[1].proximity,'OUTSIDE');assert.equal(rows[1].vehicles,0);assert.equal(rows[2].proximity,'UNLOCATED');assert.equal(rows[2].vehicles,null)
assert.equal(stationDiagnostics([fixture],schedule,hits,false)[0].proximity,'UNAVAILABLE')
assert.equal(stationDiagnostics([fixture],schedule,hits,false)[0].passages,null)
const second={...line,id:'SECOND'},two=buildNetworkSchedule([line,second],defaultNetworkState()),bothHits=[...hits,{...hits[0],lineId:'SECOND'}]
const both=stationDiagnostics([fixture],two,bothHits,true)[0];assert.equal(both.vehicles,4);assert.equal(both.passages,16)
const partial=stationDiagnostics([fixture],{...schedule,lines:[{...schedule.lines[0],line:{...line,distanceKind:'PARTIAL'}}]},hits,true)[0]
assert(partial.missing.some(text=>text.includes('raccordements exclus')))
assert.equal(LOUAGE_SURVEY_GUIDES.length,2)
const {canPrepareLouageSurvey,usableLouageIntent,louageMissionPreparation}=load('src/lib/missions-v2/louage-handoff.ts')
const actor={id:'userA',tenantId:'tenantA',role:'ADMIN',matrix:{enabled:true,isOwner:false,permissions:{missions:['read','manage','update']},disabledModules:[],revision:'r1'}}
const intent={source:'LOUAGE_DIAGNOSTIC',userId:actor.id,tenantId:actor.tenantId,matrixRevision:'r1',createdAt:new Date().toISOString(),stationIds:['near','near'],title:'Enquête louages',instructions:'Recueil à préparer'}
assert(canPrepareLouageSurvey(actor));assert(usableLouageIntent(intent,actor))
const prepared=louageMissionPreparation(intent,actor,['near']);assert.equal(prepared.visits.length,1);assert.equal(prepared.visits[0].assigneeId,null);assert.equal(prepared.templateVersionId,'louage-station-count-v1');assert.equal(prepared.dateStart,null)
assert.equal(louageMissionPreparation({...intent,surveyForm:'DRIVERS'},actor,['near']).templateVersionId,'louage-driver-tally-v1')
for(const other of [{...actor,tenantId:'tenantB'},{...actor,id:'userB'},{...actor,matrix:{...actor.matrix,revision:'r2'}},{...actor,matrix:{...actor.matrix,permissions:{missions:['read','update']}}},null]){assert(!usableLouageIntent(intent,other));assert.throws(()=>louageMissionPreparation(intent,other,['near']),/session|droits/)}
assert.throws(()=>louageMissionPreparation({...intent,stationIds:['near','foreign']},actor,['near']),/périmètre Missions/)
assert.throws(()=>louageMissionPreparation({...intent,stationIds:[]},actor,['near']),/périmètre Missions/)
const {useAppStore}=load('src/store/app-store.ts')
useAppStore.getState().setSession(actor);useAppStore.getState().setLouageMissionIntent(intent)
assert.equal(useAppStore.getState().louageMissionIntent,intent)
assert(!storage.get('carbuscope-store').includes('LOUAGE_DIAGNOSTIC'),'Never persist private handoff')
useAppStore.getState().setSession({...actor});assert.equal(useAppStore.getState().louageMissionIntent,intent)
useAppStore.getState().setSession({...actor,matrix:{...actor.matrix,revision:'r2'}});assert.equal(useAppStore.getState().louageMissionIntent,null)
useAppStore.getState().setSession(actor);useAppStore.getState().setLouageMissionIntent(intent);useAppStore.getState().setSession({...actor,tenantId:'tenantB'});assert.equal(useAppStore.getState().louageMissionIntent,null)
useAppStore.getState().setSession(actor);useAppStore.getState().setLouageMissionIntent(intent);useAppStore.getState().logout();assert.equal(useAppStore.getState().louageMissionIntent,null)
useAppStore.getState().setSession(actor);useAppStore.getState().setLouageMissionIntent(intent);useAppStore.getState().setSession({...actor,role:'SUPER_ADMIN'});assert.equal(useAppStore.getState().louageMissionIntent,null)
useAppStore.getState().setSession(actor);useAppStore.getState().setLouageMissionIntent(intent);const currentBrand=useAppStore.getState().brandSlug;useAppStore.getState().setBrandSlug(currentBrand);assert.equal(useAppStore.getState().louageMissionIntent,intent);useAppStore.getState().setBrandSlug('another-brand');assert.equal(useAppStore.getState().louageMissionIntent,null)
console.log(JSON.stringify({checks:'Distinct simulated vehicles vs repeated passages, duplicated/multiple line hits, unknown vs zero, no fake scores or station litres, partial geometry disclosure, two survey guides, tenant/user/Matrice-bound handoff, no silent station omission, unassigned local preparation, non-persistence and invalidation on session/rights/logout'}))
