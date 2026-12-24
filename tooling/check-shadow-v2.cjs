const fs=require('node:fs')
const path=require('node:path')
const Module=require('node:module')
const {parseEnv}=require('node:util')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const ts=require('typescript')
const {PrismaClient}=require('@prisma/client')
const settings={...process.env}
for(const file of ['.env','.env.local'])if(fs.existsSync(file))Object.assign(settings,parseEnv(fs.readFileSync(file,'utf8')))
const db=new PrismaClient({datasourceUrl:settings.DATABASE_URL,log:[]})
let transaction
let user
let checks=0
let pdfData
let pointsPdfData
let pdfBuffer
const proxy=new Proxy({}, {get:(_target,key)=>key==='$transaction'?async run=>run(transaction):typeof transaction?.[key]==='function'?transaction[key].bind(transaction):transaction?.[key]})
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file)
const originalLoad=Module._load
Module._load=function(request,parent,...rest){
  if(request==='@/lib/db'||request==='./db'&&parent?.filename.endsWith('administrative-reference.ts'))return {platformDb:proxy,db:proxy}
  if(request==='@/lib/auth')return {getSessionUser:async()=>user}
  if(request==='@/lib/report-pdf'){
    const helpers=originalLoad.call(this,path.resolve('src/lib/report-pdf.ts'),parent,...rest)
    return {...helpers,finish:(pdf,filename)=>{
      pdf.doc.save=()=>{}
      const result=helpers.finish(pdf,filename)
      pdfBuffer=Buffer.from(pdf.doc.output('arraybuffer'))
      return result
    }}
  }
  if(request.startsWith('@/'))request=path.resolve('src',request.slice(2))
  return originalLoad.call(this,request,parent,...rest)
}
const contract=require('../src/lib/shadow-v2/contracts.ts')
const {buildShadowPointsReport,DEFAULT_POINTS_FILTERS}=require('../src/lib/shadow-v2/points-report.ts')
const server=require('../src/lib/shadow-v2/server.ts')
const {fullMatrix}=require('../src/lib/tenant/matrix-policy.ts')
const workspaceRoute=require('../src/app/api/shadow/v2/workspace/route.ts')
const siteRoute=require('../src/app/api/shadow/v2/sites/route.ts')
const siteUpdateRoute=require('../src/app/api/shadow/v2/sites/[id]/route.ts')
const observationRoute=require('../src/app/api/shadow/v2/observations/route.ts')
const updateRoute=require('../src/app/api/shadow/v2/observations/[id]/route.ts')
const actionRoute=require('../src/app/api/shadow/v2/observations/[id]/actions/route.ts')
const historyRoute=require('../src/app/api/shadow/v2/sites/[id]/history/route.ts')
const exportRoute=require('../src/app/api/shadow/v2/export/route.ts')
function check(value,message){assert.ok(value,message);checks++}
function identity(row){return {...row,brandName:row.brand.name,spaces:[],totpEnabled:false,matrix:{tenantId:row.tenantId,enabled:true,isOwner:true,permissions:fullMatrix(),disabledModules:[],stationScope:{type:'ALL',gouvernorats:[]},revision:'qa'}}}
async function request(route,method,endpoint,body,id){
  const req=new Request('http://localhost:3001/api/shadow/v2'+endpoint,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  const response=await route[method](req,id?{params:Promise.resolve({id})}:{})
  return {status:response.status,data:await response.json()}
}
async function run(){
  const accounts=await db.user.findMany({where:{active:true,tenantId:{not:null}}})
  const brands=await db.brand.findMany()
  const users=accounts.map(account=>identity({...account,brand:brands.find(brand=>brand.id===account.tenantId)}))
  const author=users.find(account=>users.some(other=>other.id!==account.id&&other.tenantId===account.tenantId))
  const reviewer=users.find(account=>account.id!==author.id&&account.tenantId===author.tenantId)
  const foreign=users.find(account=>account.tenantId!==author.tenantId)
  check(author&&reviewer&&foreign,'Existing identities for isolated transaction')
  const values={observedAt:new Date(Date.now()-60000).toISOString(),activity:'ACTIVE',sourceKind:'FIELD',sourceReference:'RECETTE TRANSACTION ANNULÉE',confidence:'MEDIUM',products:[{product:'GAZOLE',priceMillimes:null,volumeMin:null,volumeMax:null,method:'UNKNOWN'}],notes:''}
  check(contract.observationInput.safeParse(values).success,'Unknown volume accepted')
  check(!contract.observationInput.safeParse({...values,products:[{...values.products[0],volumeMin:1}]}).success,'Partial range rejected')
  check(!contract.observationInput.safeParse({...values,sourceReference:''}).success,'Source required')
  check(!contract.observationInput.safeParse({...values,observedAt:new Date(Date.now()+86400000).toISOString()}).success,'Future observation rejected')
  check(contract.nextObservationStatus('DRAFT','VALIDATE')===null,'Validation needs verification')
  const before=await db.$queryRaw`SELECT count(*)::int AS count FROM "ShadowSiteV2"`
  try{
    await db.$transaction(async tx=>{
      transaction=tx
      user=null
      check((await request(workspaceRoute,'GET','/workspace')).status===401,'Anonymous denied')
      check((await request(exportRoute,'GET','/export?view=points')).status===401,'Anonymous report export denied')
      user=author
      const baseline=await request(workspaceRoute,'GET','/workspace')
      check(baseline.status===200,'Workspace read authorized')
      check((await request(workspaceRoute,'GET','/../overview')).status===410,'Legacy financial route retired')
      const create={requestId:randomUUID(),label:'RECETTE — transaction annulée',type:'BIDONS',address:'Test isolé',lat:36.8,lng:10.18}
      const siteResult=await request(siteRoute,'POST','/sites',create)
      check(siteResult.status===200,'Site created through normal route')
      const site=siteResult.data.site
      check(site.location.datasetVersion&&site.shared===false,'Territory version and private ownership')
      check((await request(siteRoute,'POST','/sites',create)).data.site.id===site.id,'Site retry idempotent')
      check((await request(siteRoute,'POST','/sites',{...create,label:'Autre contenu'})).status===409,'Changed retry rejected')
      const observationResult=await request(observationRoute,'POST','/observations',{requestId:randomUUID(),siteId:site.id,values})
      check(observationResult.status===200,'Observation draft created')
      let observation=observationResult.data.observation
      check(observation.values.products[0].volumeMin===null&&observation.status==='DRAFT','Unknown survives database roundtrip')
      const {requestId:siteRequest,...siteValues}=create
      const editedSite=await request(siteUpdateRoute,'PATCH','/sites/'+site.id,{version:site.version,values:{...siteValues,address:'Adresse précisée'}},site.id)
      check(editedSite.status===200&&editedSite.data.site.version===1,'Site correction uses private versioned overlay')
      check((await request(siteUpdateRoute,'PATCH','/sites/'+site.id,{version:site.version,values:siteValues},site.id)).status===409,'Stale site correction denied')
      const [snapshot]=await tx.$queryRaw`SELECT "siteSnapshot" FROM "ShadowObservationV2" WHERE id=${observation.id}`
      check(snapshot.siteSnapshot.address==='Test isolé','Earlier observation keeps original site snapshot')
      const update=await request(updateRoute,'PATCH','/observations/'+observation.id,{version:observation.version,values:{...values,notes:'Complément daté'}},observation.id)
      check(update.status===200,'Author edits draft')
      check((await request(updateRoute,'PATCH','/observations/'+observation.id,{version:observation.version,values},observation.id)).status===409,'Stale edit rejected')
      observation=update.data.observation
      let result=await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'SUBMIT'},observation.id)
      check(result.status===200&&result.data.observation.status==='SUBMITTED','Submission')
      observation=result.data.observation
      check((await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'VERIFY'},observation.id)).status===403,'Self-verification refused')
      user=foreign
      check(!(await request(workspaceRoute,'GET','/workspace')).data.sites.some(row=>row.id===site.id),'Foreign point absent')
      check((await request(historyRoute,'GET','/sites/'+site.id+'/history',undefined,site.id)).status===404,'Foreign history denied')
      check((await request(observationRoute,'POST','/observations',{requestId:randomUUID(),siteId:site.id,values})).status===404,'Foreign parent denied')
      check((await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'VERIFY'},observation.id)).status===404,'Foreign decision denied')
      check((await request(siteUpdateRoute,'PATCH','/sites/'+site.id,{version:1,values:siteValues},site.id)).status===404,'Foreign site correction denied')
      user={...reviewer,matrix:{...reviewer.matrix,isOwner:false,permissions:{shadow:['read','update']}}}
      check((await request(exportRoute,'GET','/export')).status===403,'Export requires export permission')
      check((await request(exportRoute,'GET','/export?view=points')).status===403,'Points report requires export permission')
      check((await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'VERIFY'},observation.id)).status===403,'Update permission cannot validate')
      user=reviewer
      check((await request(exportRoute,'GET','/export')).status===200,'Authorized factual export')
      check((await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'RETURN'},observation.id)).status===400,'Correction reason required')
      result=await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'RETURN',reason:'Préciser le constat'},observation.id)
      check(result.status===200&&result.data.observation.status==='CHANGES_REQUESTED','Correction requested')
      observation=result.data.observation
      user=author
      result=await request(updateRoute,'PATCH','/observations/'+observation.id,{version:observation.version,values:{...values,notes:'Constat complété'}},observation.id)
      observation=result.data.observation
      result=await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'SUBMIT'},observation.id)
      observation=result.data.observation
      user=reviewer
      result=await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'VERIFY'},observation.id)
      check(result.status===200&&result.data.observation.verifiedAt,'Verification timestamp')
      observation=result.data.observation
      check((await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version-1,action:'VALIDATE'},observation.id)).status===409,'Stale validation denied')
      result=await request(actionRoute,'POST','/observations/'+observation.id+'/actions',{version:observation.version,action:'VALIDATE'},observation.id)
      check(result.status===200&&result.data.observation.status==='VALIDATED'&&result.data.observation.validatedBy===reviewer.id,'Validated by reviewer')
      observation=result.data.observation
      user=author
      check((await request(updateRoute,'PATCH','/observations/'+observation.id,{version:observation.version,values},observation.id)).status===409,'Finalized edit denied')
      const history=await request(historyRoute,'GET','/sites/'+site.id+'/history',undefined,site.id)
      check(history.status===200&&history.data.events.some(event=>event.action==='RETURN'&&event.reason==='Préciser le constat')&&history.data.events.some(event=>event.action==='VALIDATE'),'Decision history with reasons')
      await tx.$executeRawUnsafe('SAVEPOINT immutable_check')
      let blocked=false
      try{await tx.$executeRaw`UPDATE "ShadowObservationV2" SET version=version+1 WHERE id=${observation.id}`}catch{blocked=true;await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT immutable_check')}
      check(blocked,'Finalized observation immutable in PostgreSQL')
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT immutable_check')
      await tx.$executeRawUnsafe('SAVEPOINT event_check')
      blocked=false
      try{await tx.$executeRaw`UPDATE "ShadowEventV2" SET reason='mutation' WHERE "observationId"=${observation.id}`}catch{blocked=true;await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT event_check')}
      check(blocked,'History immutable in PostgreSQL')
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT event_check')
      const commonId=randomUUID()
      await tx.$executeRaw`INSERT INTO "ShadowSiteV2" (id,"requestId",code,label,type,lat,lng,location) VALUES (${commonId},${randomUUID()},${'QA-'+commonId},'Référence commune de recette','AUTRE',36.8,10.18,${JSON.stringify(site.location)}::jsonb)`
      user=author
      const custom=await request(siteUpdateRoute,'PATCH','/sites/'+commonId,{version:0,values:{...siteValues,type:'AUTRE',address:'',label:'Libellé privé de recette'}},commonId)
      check(custom.status===200&&custom.data.site.label==='Libellé privé de recette'&&custom.data.site.shared,'Shared reference customized privately')
      const customFields=await tx.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:author.tenantId,entityType:'SHADOW_SITE',entityId:commonId}}})
      check(Object.keys(customFields.values).length===1&&customFields.values.label==='Libellé privé de recette','Untouched reference fields continue to inherit')
      user=foreign
      const foreignWorkspace=await request(workspaceRoute,'GET','/workspace')
      check(foreignWorkspace.data.sites.find(row=>row.id===commonId).label==='Référence commune de recette','Other tenant keeps source value')
      user=author
      pdfData=(await request(exportRoute,'GET','/export')).data
      const governorate=site.location.governorates[0].code
      const pointsExport=await request(exportRoute,'GET','/export?view=points&governorate='+encodeURIComponent(governorate))
      pointsPdfData=pointsExport.data
      const reportRow=pointsPdfData.report.rows.find(row=>row.id===site.id)
      check(pointsExport.status===200&&reportRow.state==='ACTIVE'&&reportRow.products[0]==='GAZOLE','Validated point included in governorate report')
      check(!pointsPdfData.workspace,'Report export returns only projected data')
      const anotherArea=await request(exportRoute,'GET','/export?view=points&governorate=other-area')
      check(anotherArea.status===200&&anotherArea.data.report.rows.length===0,'Governorate filter used on server')
      check((await request(exportRoute,'GET','/export?view=points&from=2026-12-03&to=2026-12-02')).status===400,'Reversed report dates rejected')
      check((await request(exportRoute,'GET','/export?view=points&from=2026-02-30')).status===400,'Invalid calendar day rejected')
      user=foreign
      const forced=await request(exportRoute,'GET','/export?view=points&brand='+encodeURIComponent(author.brand.slug))
      check(forced.status===200&&!forced.data.report.rows.some(row=>row.id===site.id),'Forced brand does not expose foreign point in report')
      const sample={...pdfData.workspace,sites:[site]}
      const observationAt=(id,observedAt,status,activity)=>({...observation,id,status,receivedAt:observedAt,values:{...observation.values,observedAt,activity}})
      const active=observationAt('a','2026-12-02T23:00:00.000Z','VALIDATED','ACTIVE')
      const closed=observationAt('b','2026-12-03T12:00:00.000Z','VALIDATED','CLOSED')
      const pending=observationAt('c','2026-12-03T15:00:00.000Z','CHANGES_REQUESTED','ACTIVE')
      const draft=observationAt('d','2026-12-03T16:00:00.000Z','DRAFT','ACTIVE')
      const rejected=observationAt('e','2026-12-03T17:00:00.000Z','REJECTED','ACTIVE')
      const make=(observations,filters=DEFAULT_POINTS_FILTERS)=>buildShadowPointsReport({...sample,observations},filters)
      const closedReport=make([pending,closed,active,draft,rejected])
      check(closedReport.rows.length===1&&closedReport.rows[0].state==='CLOSED'&&closedReport.counts.active===0&&closedReport.counts.inactive===1,'Closure supersedes active without duplicating point')
      check(closedReport.rows[0].followUp.status==='CHANGES_REQUESTED','Later follow-up is surfaced without overriding validated activity')
      check(make([pending,draft,rejected]).rows[0].state==='FOLLOW_UP','Pending-only point is subject to follow-up')
      check(make([draft,rejected]).rows.length===0,'Draft and rejected observations excluded')
      check(make([active],{...DEFAULT_POINTS_FILTERS,from:'2026-12-03',to:'2026-12-03'}).counts.active===1,'Period includes midnight in Tunisia')
      check(make([active],{...DEFAULT_POINTS_FILTERS,to:'2026-12-02'}).rows.length===0,'Period excludes observation already on next local day')
      check(make([{...closed,values:{...closed.values,activity:'NOT_FOUND'}}]).rows[0].state==='NOT_FOUND','Non-found point is tracked separately')
      check(make([{...closed,values:{...closed.values,activity:'UNKNOWN'}}]).counts.followUp===1,'Validated uncertainty does not become active')
      throw new Error('ROLLBACK_SHADOW_QA')
    },{timeout:60000})
  }catch(error){if(error.message!=='ROLLBACK_SHADOW_QA')throw error}
  const after=await db.$queryRaw`SELECT count(*)::int AS count FROM "ShadowSiteV2"`
  check(before[0].count===after[0].count,'All fixtures rolled back')
  const originalFetch=global.fetch
  global.fetch=async()=>({ok:true,json:async()=>pdfData})
  try{
    const {downloadShadowRegisterPdf,downloadShadowPointsPdf}=require('../src/lib/shadow-v2/report-pdf.ts')
    const result=await downloadShadowRegisterPdf('agil')
    check(pdfBuffer.subarray(0,5).toString()==='%PDF-','Real PDF generated')
    check(result.sizeKb>0&&result.filename.startsWith('black-baril-shadow-'),'PDF size and identity')
    global.fetch=async url=>{
      const query=new URL(url,'http://localhost:3001').searchParams
      check(query.get('view')==='points'&&query.get('governorate')===pointsPdfData.report.filters.governorate,'PDF requests the selected filters')
      return {ok:true,json:async()=>pointsPdfData}
    }
    const pointsResult=await downloadShadowPointsPdf('',pointsPdfData.report.filters)
    check(pdfBuffer.subarray(0,5).toString()==='%PDF-'&&pointsResult.filename.startsWith('black-baril-shadow-points-'),'Points report PDF generated')
  }finally{global.fetch=originalFetch}
  console.log(JSON.stringify({ok:true,checks,fixturesCommitted:false}))
}
run().catch(error=>{console.error(error.code||error.stack||error.message);process.exitCode=1}).finally(()=>db.$disconnect())
