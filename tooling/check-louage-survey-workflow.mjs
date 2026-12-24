import fs from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import {load,stationValues,driverValues,makeAnswers,reportFor} from './check-louage-surveys.mjs'
const {fullMatrix,allows}=load('src/lib/tenant/matrix-policy.ts'),{TenantScopeError}=load('src/lib/tenant/prisma-scope.ts')
const access=load('src/lib/missions-v2/access.ts'),reportContract=load('src/lib/missions-v2/report-contract.ts'),surveys=load('src/lib/missions-v2/louage-surveys.ts'),templates=load('src/lib/missions-v2/templates.ts')
const station=templates.findMissionTemplate(surveys.LOUAGE_STATION_FORM),answers=makeAnswers(station,stationValues)
let actor=null
const agent={id:'agent',name:'Agent',tenantId:'A',role:'AGENT',matrix:{enabled:true,isOwner:false,disabledModules:[],permissions:{missions:['read','update'],traffic:['read']},stationScope:{type:'ALL',gouvernorats:[]}}}
const manager={...agent,id:'manager',name:'Responsable',role:'ADMIN',matrix:{...agent.matrix,permissions:fullMatrix()}}
const compile=(file,deps)=>{const unit={exports:{}};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(unit.exports,name=>{if(!(name in deps))throw Error('Unexpected '+name+' in '+file);return deps[name]});return unit.exports}
const next={'next/server':{NextResponse:{json:(body,options)=>Response.json(body,options)}}},auth={'@/lib/auth':{getSessionUser:async()=>actor}}
const policy=load('src/lib/tenant/matrix-routes.ts'),guard=compile('src/lib/tenant/matrix-route-guard.ts',{...next,...auth,'./matrix-routes':policy,'./prisma-scope':{TenantScopeError},'./matrix-policy':{allows},'./request-audit':{auditRequest:async(_actor,_req,run)=>run()},'./matrix':{requireMatrix:async(user,module,action)=>{if(!allows(user.matrix,module,action))throw new TenantScopeError('Denied')}}})
const errors=compile('src/lib/tenant/route-errors.ts',{...next,'./prisma-scope':{TenantScopeError},'./platform-write-policy':{canWritePlatform:()=>false},'@/lib/territoire/rattacher':{LieuInconnuError:class extends Error{},reponseLieuInconnu:()=>({})}})
let state={visit:{id:'visit1',tenantId:'A',campaignId:'campaign',stationId:'station',assigneeId:'agent',status:'IN_PROGRESS',version:1},report:null,events:[]}
const campaign={id:'campaign',tenantId:'A',title:'Recueil',status:'LAUNCHED',dateStart:new Date('2026-11-20'),dateEnd:new Date('2026-11-20')}
const matches=where=>where.tenantId===state.visit.tenantId&&(!where.id||where.id===state.visit.id)&&(!where.assigneeId||where.assigneeId===state.visit.assigneeId)
const tx={
 $queryRaw:async()=>[],missionCampaignV2:{findFirst:async()=>campaign},
 missionVisitV2:{findFirst:async({where})=>matches(where)?{...state.visit}:null,updateMany:async({where,data})=>{if(!matches(where)||where.version!==state.visit.version||where.status!==state.visit.status)return {count:0};state.visit={...state.visit,status:data.status,version:state.visit.version+1};return {count:1}}},
 tenantCatalogValue:{findUnique:async({where})=>{assert.equal(where.tenantId_entityType_entityId.tenantId,'A');return state.report?{values:state.report}:null},upsert:async({where,create,update})=>{assert.equal(where.tenantId_entityType_entityId.tenantId,'A');state.report=structuredClone(update.values??create.values)}},
 missionEventV2:{create:async({data})=>{const event={...data,id:'event'+state.events.length};state.events.push(event);return event},findFirst:async()=>[...state.events].reverse().find(event=>event.action==='REPORT_SUBMITTED')??null},
}
const platform={...tx,$transaction:async run=>{const before=structuredClone(state);try{return await run(tx)}catch(error){state=before;throw error}}}
const storage=compile('src/lib/missions-v2/reports.ts',{'@/lib/db':{platformDb:platform},'./report-contract':reportContract})
const handler=compile('src/lib/missions-v2/report-handler.ts',{...next,...auth,'@/lib/db':{platformDb:platform},'@/lib/tenant/matrix':{stationInScope:()=>true},'./access':access,'./agent':{assignedVisit:async user=>user.tenantId===state.visit.tenantId&&user.id===state.visit.assigneeId?{...state.visit}:null,agentVisitDto:()=>({station:{brandId:'agil',governorat:'Tunis'}})},'./template-storage':{campaignForm:async()=>station},'./reports':storage,'./workflow':load('src/lib/missions-v2/workflow.ts'),'./report-contract':reportContract,'./louage-surveys':surveys})
const req=body=>new Request('http://localhost/api/missions/v2/agent/visits/visit1/report',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),context={params:Promise.resolve({id:'visit1'})}
actor=agent
assert.equal((await handler.agentReportWrite(req({version:1,answers:answers.slice(0,2)}),context)).status,200)
assert.equal(state.visit.version,2)
assert.equal((await handler.agentReportWrite(req({version:2}),context,true)).status,422)
assert.equal(state.visit.version,2)
const wrong=makeAnswers(station,{...stationValues,'station.entries':1})
assert.equal((await handler.agentReportWrite(req({version:2,answers:wrong}),context)).status,422)
assert.equal((await handler.agentReportWrite(req({version:2,answers,tenantId:'B'}),context)).status,400)
assert.equal((await handler.agentReportWrite(req({version:2,answers}),context)).status,200)
assert.equal(state.report.answers.find(a=>a.questionId==='station.litres').result.value,800)
assert.equal((await handler.agentReportWrite(req({version:3}),context,true)).status,200);assert.equal(state.visit.status,'SUBMITTED');assert.equal(state.report.review,null)
const review=compile('src/app/api/missions/v2/visits/[id]/report/review/route.ts',{...next,...auth,'@/lib/db':{db:platform,platformDb:platform},'@/lib/tenant/matrix-route-guard':guard,'@/lib/tenant/route-errors':errors,'@/lib/missions-v2/access':access,'@/lib/missions-v2/report-access':{reportRights:async()=>({review:true})},'@/lib/missions-v2/report-contract':reportContract,'@/lib/missions-v2/reports':storage,'@/lib/missions-v2/workflow':load('src/lib/missions-v2/workflow.ts'),'@/lib/missions-v2/louage-surveys':surveys})
const reviewReq=()=>new Request('http://localhost/api/missions/v2/visits/visit1/report/review',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:4,decision:'VALIDATED',reason:'Contrôle des pièces'})})
actor={...manager,id:'agent'};assert.equal((await review.POST(reviewReq(),context)).status,403)
actor=manager;assert.equal((await review.POST(reviewReq(),context)).status,200);assert.equal(state.visit.status,'VALIDATED');assert.equal(state.report.review.reviewedBy,'manager');assert.equal(state.events.at(-1).action,'REPORT_VALIDATED')
assert.equal(surveys.validatedLouageSurvey(state.report,{visitId:'visit1',campaignId:'campaign',campaignTitle:'Recueil',stationId:'station'}).meanDocumentedLitres,80)
actor={...agent,tenantId:'B'};assert.equal((await handler.agentReportWrite(req({version:5,answers}),context)).status,404)

// Real read route and Matrice guard over a scoped in-memory delegate: no test
// writes to the user's database. Both tenant and report membership are asserted.
let queryScope,docScope
const visits=[{...state.visit,updatedAt:new Date(),campaign,members:[]},{id:'foreign',tenantId:'B',stationId:'station',status:'VALIDATED',campaignId:'B',campaign,members:[]},{id:'pending',tenantId:'A',stationId:'station',status:'SUBMITTED',campaignId:'campaign',campaign,members:[]},{id:'broken',tenantId:'A',stationId:'station',status:'VALIDATED',campaignId:'campaign',campaign,members:[]}]
const allowed=(where,row)=>row.tenantId===where.tenantId&&row.stationId===where.stationId&&row.status===where.status&&(!where.id||row.id===where.id)&&(!where.campaign||row.members.some(member=>member.tenantId===where.tenantId&&member.userId===where.campaign.members.some.userId&&where.campaign.members.some.role.in.includes(member.role)))
const readDb={missionVisitV2:{findMany:async({where})=>{queryScope=where;return visits.filter(row=>allowed(where,row))},findFirst:async({where})=>visits.find(row=>allowed(where,row))??null},tenantCatalogValue:{findMany:async({where})=>{docScope=where;return where.entityId.in.map(id=>({entityId:id,values:id==='visit1'?state.report:{...state.report,review:null}}))}}}
const route=compile('src/app/api/louages/observations/route.ts',{...next,...auth,'@/lib/db':{platformDb:readDb},'@/lib/tenant/stations':{loadTenantStations:async user=>{assert.equal(user.tenantId,actor.tenantId);return [{id:'station'}]}},'@/lib/tenant/matrix-route-guard':guard,'@/lib/tenant/route-errors':errors,'@/lib/missions-v2/access':access,'@/lib/missions-v2/survey-read-scope':load('src/lib/missions-v2/survey-read-scope.ts'),'@/lib/missions-v2/reports':storage,'@/lib/missions-v2/louage-surveys':surveys})
const get=async(search='stationId=station')=>{const request=new Request('http://localhost/api/louages/observations?'+search);request.nextUrl=new URL(request.url);return route.GET(request)}
actor=null;assert.equal((await get()).status,401)
actor={...manager,matrix:{...manager.matrix,permissions:{traffic:['read']}}};assert.equal((await get()).status,403)
actor=manager;assert.equal((await get('stationId=station&tenantId=B')).status,400);assert.equal((await get('stationId=missing')).status,404);assert.equal((await get('stationId=station&cursor=foreign')).status,404)
const response=await get(),page=await response.json();assert.equal(page.records.length,1);assert.equal(page.records[0].meanDocumentedLitres,80);assert.equal(page.unavailable,1);assert.equal(queryScope.tenantId,'A');assert.equal(docScope.tenantId,'A');assert(!docScope.entityId.in.includes('foreign'));assert(!docScope.entityId.in.includes('pending'));assert.match(response.headers.get('cache-control'),/private.*no-store/)
actor={...agent,id:'outsider'};assert.equal((await(await get()).json()).records.length,0)
visits[0].members=[{tenantId:'A',userId:'outsider',role:'REVIEWER'}];assert.equal((await(await get()).json()).records.length,1)
visits[0].members[0].role='VIEWER';assert.equal((await(await get()).json()).records.length,0)
console.log(JSON.stringify({checks:'Actual handlers with isolated delegates: partial draft, invalid/forged write rejection, saved numeric JSON, submission, separate responsible validation and history, foreign writes 404; read Matrice/tenant/station/cursor/membership scope, pending and invalid records excluded, private response headers'}))
