import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { signature, sourceModule, type CenterReport } from '@/lib/report-center'
import { REPORT_PLAN_KIND as PLAN, REPORT_RUN_KIND as RUN, nextReportRun, scheduledDefinition, type Delivery, type Program, type ProgramInput, type ProgramRun, type Recipient } from '@/lib/report-programming'
import { readReportLink, reportLink, reportMailMode, sendReportMail } from '@/lib/report-mail'
import { centerPdf } from '@/lib/center-pdf'
import type { SessionUser } from '@/lib/types'
import { allows } from './matrix-policy'
import { requireMatrix, resolveMatrixAccess } from './matrix'
import { TenantScopeError } from './prisma-scope'
import { runInTenantScope } from './context'
import { centerSnapshot, reportDigest, reportSnapshotMatches, REPORT_CENTER_KIND, ReportConflict } from './report-center'

const WEEK = 7*864e5
const docKey = (tenantId:string,entityType:string,entityId:string)=>({tenantId_entityType_entityId:{tenantId,entityType,entityId}})
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
const recipientKey=(recipient:Recipient)=>createHash('sha256').update(recipient.kind+':'+recipient.value).digest('hex').slice(0,40)
const decode=<T>(value:Prisma.JsonValue)=>value as unknown as T
type RecordRow = {tenantId:string;entityId:string;version:number;values:Prisma.JsonValue}

function tenant(actor:SessionUser){
  if(!actor.tenantId||actor.role==='SUPER_ADMIN')throw new TenantScopeError('Ouvrez un espace enseigne pour programmer un rapport.')
  return actor.tenantId
}
const scopeOf=(actor:SessionUser)=>signature(actor.matrix?.stationScope)
const planFrom=(row:RecordRow):Program=>({...decode<Program>(row.values),id:row.entityId,version:row.version})
const canExport=(actor:SessionUser,definition:Program['definition'])=>allows(actor.matrix,'reports','export')&&allows(actor.matrix,sourceModule(definition.template),'export')
const canRead=(actor:SessionUser,definition:Program['definition'],scope:string)=>allows(actor.matrix,'reports')&&allows(actor.matrix,sourceModule(definition.template))&&scopeOf(actor)===scope

async function actorFor(tenantId:string,id:string):Promise<SessionUser|null>{
  const member=await platformDb.user.findFirst({where:{id,tenantId,active:true},select:{id:true,email:true,name:true,role:true,totpEnabled:true,tenant:{select:{slug:true,name:true}}}})
  if(!member||!member.tenant||member.role==='SUPER_ADMIN')return null
  const actor={id:member.id,tenantId,email:member.email,name:member.name,role:member.role,brandSlug:member.tenant.slug,brandName:member.tenant.name,totpEnabled:member.totpEnabled,spaces:[]}
  return {...actor,matrix:await resolveMatrixAccess(platformDb,actor)}
}

function canManage(actor:SessionUser,plan:Program){
  return plan.scope===scopeOf(actor)&&canExport(actor,plan.definition)&&(plan.ownerId===actor.id||allows(actor.matrix,'reports','manage'))
}

async function getPlan(actor:SessionUser,id:string){
  const row=await platformDb.tenantCatalogValue.findUnique({where:docKey(tenant(actor),PLAN,id)})
  if(!row)throw new TenantScopeError('Programmation indisponible.')
  const plan=planFrom(row)
  if(!canManage(actor,plan))throw new TenantScopeError('Programmation indisponible dans votre périmètre.')
  return plan
}

export async function readProgramming(actor:SessionUser){
  const tenantId=tenant(actor)
  await requireMatrix(actor,'reports')
  const [rows,members,runs]=await Promise.all([
    platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:PLAN},orderBy:{updatedAt:'desc'}}),
    allows(actor.matrix,'reports','export')?platformDb.user.findMany({where:{tenantId,active:true,role:{not:'SUPER_ADMIN'}},select:{id:true,name:true,email:true},orderBy:{name:'asc'}}):[],
    platformDb.tenantCatalogValue.findMany({where:{tenantId,entityType:RUN},orderBy:{createdAt:'desc'},take:120}),
  ])
  const plans=rows.map(planFrom).filter(plan=>canManage(actor,plan))
  const ids=new Set(plans.map(plan=>plan.id))
  return {plans,members,mode:reportMailMode(),runs:runs.map(row=>decode<ProgramRun>(row.values)).filter(run=>ids.has(run.planId)&&run.scope===scopeOf(actor)),canCreate:allows(actor.matrix,'reports','create')&&allows(actor.matrix,'reports','export'),canUpdate:allows(actor.matrix,'reports','update')}
}

async function internalAddress(tenantId:string,email:string){
  return Boolean(await platformDb.user.findFirst({where:{tenantId,email:{equals:email,mode:'insensitive'}},select:{id:true}}))
}

async function resolveDeliveries(tenantId:string,plan:Pick<Program,'recipients'|'definition'|'scope'>):Promise<Delivery[]>{
  const resolved:Delivery[]=[]
  for(const recipient of plan.recipients){
    if(recipient.kind==='external'&&await internalAddress(tenantId,recipient.value))throw new TenantScopeError('Sélectionnez les comptes de votre enseigne dans la liste des destinataires internes.')
    const member=recipient.kind==='member'?await actorFor(tenantId,recipient.value):null
    if(recipient.kind==='member'&&(!member||!canRead(member,plan.definition,plan.scope)))throw new TenantScopeError('Un destinataire interne n’a pas accès à cette source et à ce périmètre.')
    resolved.push({...recipient,key:recipientKey(recipient),email:member?.email??recipient.value,status:'PENDING',attempts:0,at:null})
  }
  if(new Set(resolved.map(row=>row.email.toLowerCase())).size!==resolved.length)throw new ReportConflict('La même adresse a été choisie plusieurs fois.')
  return resolved
}

export async function saveProgram(actor:SessionUser,input:ProgramInput,id?:string,version?:number){
  const tenantId=tenant(actor)
  await requireMatrix(actor,'reports',id?'update':'create')
  if(!canExport(actor,input.definition))throw new TenantScopeError('L’export Rapports et l’export de la source sont requis.')
  const previous=id?await getPlan(actor,id):null
  if(previous&&previous.version!==version)throw new ReportConflict('Cette programmation a changé. Actualisez la liste.')
  await resolveDeliveries(tenantId,{...input,scope:scopeOf(actor)})
  const plan:Program={...input,id:previous?.id??randomUUID(),ownerId:actor.id,scope:scopeOf(actor),version:(previous?.version??0)+1,activeMode:null,nextAt:null,createdAt:previous?.createdAt??new Date().toISOString()}
  return persistPlan(actor,plan,previous,'SAVE')
}

async function persistPlan(actor:SessionUser,plan:Program,previous:Program|null,action:string){
  const tenantId=tenant(actor)
  return platformDb.$transaction(async tx=>{
    const access=await resolveMatrixAccess(tx as unknown as typeof platformDb,actor)
    const fresh={...actor,matrix:access}
    if(!allows(access,'reports',previous?'update':'create')||!canExport(fresh,plan.definition)||scopeOf(fresh)!==plan.scope)throw new TenantScopeError('Vos droits ont changé. Actualisez votre session.')
    if(previous){
      const changed=await tx.tenantCatalogValue.updateMany({where:{tenantId,entityType:PLAN,entityId:plan.id,version:previous.version},data:{values:json(plan),version:{increment:1}}})
      if(changed.count!==1)throw new ReportConflict('Cette programmation a changé. Actualisez la liste.')
    }else await tx.tenantCatalogValue.create({data:{tenantId,entityType:PLAN,entityId:plan.id,kind:'PRIVATE',values:json(plan)}})
    await tx.tenantDataAudit.create({data:{tenantId,entityType:PLAN,entityId:plan.id,actorId:actor.id,actorName:actor.name,action,before:{recipients:previous?.recipients.length??0},after:{recipients:plan.recipients.length,activeMode:plan.activeMode}}})
    return plan
  })
}

export async function toggleProgram(actor:SessionUser,id:string,version:number,active:boolean){
  const plan=await getPlan(actor,id)
  if(plan.version!==version)throw new ReportConflict('Cette programmation a changé. Actualisez la liste.')
  const owner=await actorFor(tenant(actor),plan.ownerId)
  const mode=active?reportMailMode():null
  if(active&&(!mode||!owner||!canExport(owner,plan.definition)||scopeOf(owner)!==plan.scope))throw new ReportConflict('La diffusion ou les droits du responsable doivent être configurés avant activation.')
  if(active)await resolveDeliveries(tenant(actor),plan)
  return persistPlan(actor,{...plan,version:version+1,activeMode:mode,nextAt:mode?nextReportRun(plan.timing,new Date()):null},plan,active?'ENABLE':'PAUSE')
}

function makeRun(plan:Program,mode:ProgramRun['mode'],dueAt:string,deliveries:Delivery[]):ProgramRun{
  const now=Date.now()
  return {id:randomUUID(),planId:plan.id,name:plan.name,ownerId:plan.ownerId,scope:plan.scope,mode,dueAt,reportId:randomUUID(),definition:scheduledDefinition(plan.definition,plan.timing,dueAt),ready:true,leaseUntil:null,retryAt:null,error:null,generationAttempts:0,sentLinkUntil:new Date(now+WEEK).toISOString(),deliveries}
}

async function reportForRun(tenantId:string,run:ProgramRun,owner:SessionUser):Promise<CenterReport>{
  const where=docKey(tenantId,REPORT_CENTER_KIND,run.reportId)
  const existing=await platformDb.tenantCatalogValue.findUnique({where})
  if(existing)return decode<CenterReport>(existing.values)
  const snapshot=await runInTenantScope(owner,()=>centerSnapshot(owner,run.definition))
  const now=new Date().toISOString()
  const created:CenterReport={id:run.reportId,title:run.mode==='test'?`Recette · ${run.name}`:run.name,definition:run.definition,state:'FINAL',version:1,authorId:owner.id,author:owner.name,createdAt:now,updatedAt:now,finalizedAt:now,parentId:null,scopeSignature:run.scope,snapshot,hash:reportDigest(snapshot)}
  centerPdf(created)
  const row=await platformDb.tenantCatalogValue.upsert({where,create:{tenantId,entityId:created.id,entityType:REPORT_CENTER_KIND,kind:'PRIVATE',values:json(created)},update:{}})
  return decode<CenterReport>(row.values)
}

export async function testProgram(actor:SessionUser,id:string){
  const plan=await getPlan(actor,id), tenantId=tenant(actor)
  const value:Recipient={kind:'member',value:actor.id}
  const at=new Date().toISOString()
  const run=makeRun({...plan,ownerId:actor.id},'test',at,[{...value,key:recipientKey(value),email:actor.email,status:'CAPTURED',attempts:1,at}])
  const report=await reportForRun(tenantId,run,actor)
  run.deliveries[0].message=`${report.title}\n${report.snapshot.territory} · ${report.snapshot.period}\nCourriel capturé pour ${actor.email}.`
  run.ready=false
  await platformDb.tenantCatalogValue.create({data:{tenantId,entityType:RUN,entityId:run.id,kind:'PRIVATE',values:json(run)}})
  return run
}

async function enqueue(row:RecordRow,plan:Program,dueAt:string,now:Date){
  const mode=plan.activeMode
  if(!mode)return false
  const owner=await actorFor(row.tenantId,plan.ownerId)
  const valid=owner&&canExport(owner,plan.definition)&&scopeOf(owner)===plan.scope
  const deliveries:Delivery[]=[]
  if(valid)for(const recipient of plan.recipients){
    const member=recipient.kind==='member'?await actorFor(row.tenantId,recipient.value):null
    const permitted=recipient.kind==='external'?!await internalAddress(row.tenantId,recipient.value):Boolean(member&&canRead(member,plan.definition,plan.scope))
    deliveries.push({...recipient,key:recipientKey(recipient),email:recipient.kind==='external'?recipient.value:member?.email??'',status:permitted?'PENDING':'SKIPPED',attempts:0,at:null})
  }
  const run=makeRun(plan,mode,dueAt,deliveries)
  if(!valid){run.ready=false;run.error='Le responsable a perdu l’accès à la source ou au périmètre.'}
  const updated={...plan,version:row.version+1,nextAt:valid?nextReportRun(plan.timing,now):null,activeMode:valid?mode:null}
  return platformDb.$transaction(async tx=>{
    const claimed=await tx.tenantCatalogValue.updateMany({where:{tenantId:row.tenantId,entityType:PLAN,entityId:row.entityId,version:row.version},data:{values:json(updated),version:{increment:1}}})
    if(claimed.count!==1)return false
    await tx.tenantCatalogValue.create({data:{tenantId:row.tenantId,entityType:RUN,entityId:run.id,kind:'PRIVATE',values:json(run)}})
    return true
  })
}

async function processRun(row:RecordRow, now:Date){
  const run=decode<ProgramRun>(row.values), tenantId=row.tenantId
  let version=row.version
  const save=async()=>{
    const changed=await platformDb.tenantCatalogValue.updateMany({where:{tenantId,entityType:RUN,entityId:run.id,version},data:{values:json(run),version:{increment:1}}})
    if(changed.count===1)version++
    return changed.count===1
  }
  run.leaseUntil=new Date(now.getTime()+5*60e3).toISOString()
  if(!await save())return false
  try {
    const planRow=await platformDb.tenantCatalogValue.findUnique({where:docKey(tenantId,PLAN,run.planId)})
    const plan=planRow&&planFrom(planRow)
    const owner=await actorFor(tenantId,run.ownerId)
    if(!plan||!run.ready||!owner||!canExport(owner,run.definition)||scopeOf(owner)!==run.scope||plan.ownerId!==run.ownerId||plan.activeMode!==run.mode){
      run.error='La programmation ou les autorisations ont changé.';run.ready=false
      for(const delivery of run.deliveries)if(delivery.status==='PENDING'||delivery.status==='SENDING')delivery.status='SKIPPED'
      return true
    }
    if(now.getTime()>Date.parse(run.sentLinkUntil)-WEEK+23*3600e3){
      run.ready=false;run.error='Fenêtre de reprise expirée.'
      for(const delivery of run.deliveries)if(delivery.status==='PENDING'||delivery.status==='SENDING')delivery.status='FAILED'
      return true
    }
    run.generationAttempts++
    if(!await save())return false
    const report=await reportForRun(tenantId,run,owner)
    run.error=null
    const seen=new Set<string>()
    const recipients=new Set(plan.recipients.map(recipientKey))
    for(const delivery of run.deliveries){
      if(delivery.status==='ACCEPTED'||delivery.status==='CAPTURED'){seen.add(delivery.email.toLowerCase());continue}
      if(delivery.status!=='PENDING'&&delivery.status!=='SENDING')continue
      if(delivery.kind==='external'&&await internalAddress(tenantId,delivery.email)){delivery.status='SKIPPED';continue}
      const member=delivery.kind==='member'?await actorFor(tenantId,delivery.value):null
      if(!recipients.has(delivery.key)|| seen.has(delivery.email.toLowerCase()) || delivery.kind==='member'&&(!member||member.email.toLowerCase()!==delivery.email.toLowerCase()||!canRead(member,run.definition,run.scope))){delivery.status='SKIPPED';continue}
      seen.add(delivery.email.toLowerCase())
      const freshPlan=await platformDb.tenantCatalogValue.findUnique({where:docKey(tenantId,PLAN,run.planId)})
      if(!freshPlan||planFrom(freshPlan).activeMode!==run.mode||!planFrom(freshPlan).recipients.some(recipient=>recipientKey(recipient)===delivery.key)){delivery.status='SKIPPED';continue}
      const freshOwner=await actorFor(tenantId,run.ownerId)
      if(!freshOwner||!canExport(freshOwner,run.definition)||scopeOf(freshOwner)!==run.scope){delivery.status='SKIPPED';continue}
      if(delivery.status!=='SENDING')delivery.attempts++
      delivery.status='SENDING'
      delivery.at=new Date().toISOString()
      run.leaseUntil=new Date(Date.now()+5*60e3).toISOString()
      if(!await save())return false
      try {
        const summary=`${report.title}\n${report.snapshot.territory} · ${report.snapshot.period}`
        if(run.mode==='capture'){
          delivery.message=summary+'\nCourriel capturé en recette.'
          delivery.status='CAPTURED'
        }else{
          const url=new URL('/api/reports/delivery',process.env.REPORT_EMAIL_PUBLIC_URL)
          if(delivery.kind==='external')url.searchParams.set('token',reportLink({tenant:tenantId,run:run.id,recipient:delivery.key,expires:Date.parse(run.sentLinkUntil)}))
          else url.searchParams.set('run',run.id)
          const access=delivery.kind==='member'?'Connectez-vous à BLACK BARIL avec votre compte pour ouvrir le PDF.':'Le lien de téléchargement expire au bout de sept jours.'
          delivery.providerId=await sendReportMail(delivery.email,report.title,`${summary}\n\n${access}\nTélécharger le PDF : ${url.href}\n`, `report/${run.id}/${delivery.key}`)
          delivery.status='ACCEPTED';delete delivery.message
        }
      }catch(error){
        delivery.status=delivery.attempts>=3?'FAILED':'PENDING'
        delivery.message=error instanceof Error&&error.message.startsWith('Service e-mail')?error.message:'Connexion au service d’envoi indisponible.'
      }
      if(!await save())return false
    }
    run.ready=run.deliveries.some(delivery=>delivery.status==='PENDING'||delivery.status==='SENDING')
  }catch(error){
    console.error('Report generation failed',error instanceof Error?error.name:'UnknownError')
    run.error='La génération du rapport a échoué.'
    run.ready=run.generationAttempts<3
  }finally{
    run.leaseUntil=null
    run.retryAt=run.ready?new Date(Date.now()+10*60e3).toISOString():null
    await save()
  }
  return true
}

export async function runDuePrograms(now=new Date()){
  const mode=reportMailMode()
  if(!mode)return {enqueued:0,completed:0}
  const stamp=now.toISOString()
  const plans=await platformDb.tenantCatalogValue.findMany({where:{entityType:PLAN,values:{path:['activeMode'],equals:mode}}})
  let enqueued=0,completed=0
  for(const row of plans.filter(row=>{const plan=planFrom(row);return plan.nextAt&&plan.nextAt<=stamp}).slice(0,15)){
    const plan=planFrom(row)
    if(plan.nextAt&&await enqueue(row,plan,plan.nextAt,now))enqueued++
  }
  const runs=await platformDb.tenantCatalogValue.findMany({where:{entityType:RUN,AND:[{values:{path:['ready'],equals:true}},{values:{path:['mode'],equals:mode}}]},orderBy:{createdAt:'asc'}})
  for(const row of runs.filter(row=>{const run=decode<ProgramRun>(row.values);return (!run.leaseUntil||run.leaseUntil<stamp)&&(!run.retryAt||run.retryAt<=stamp)}).slice(0,15))if(await processRun(row,now))completed++
  return {enqueued,completed}
}

export async function deliveredReport(actor:SessionUser|null,runId:string|null,token:string|null){
  const signed=token?readReportLink(token):null
  const tenantId=token?signed?.tenant:actor?.tenantId, id=token?signed?.run:runId
  if(!tenantId||!id)return null
  const record=await platformDb.tenantCatalogValue.findUnique({where:docKey(tenantId,RUN,id)})
  if(!record)return null
  const run=decode<ProgramRun>(record.values)
  if(Date.parse(run.sentLinkUntil)<=Date.now())return null
  if(signed){
    const delivery=run.deliveries.find(row=>row.key===signed.recipient&&row.kind==='external'&&row.status==='ACCEPTED')
    if(!delivery||run.mode!=='live'||await internalAddress(tenantId,delivery.email))return null
    const [planRow,owner]=await Promise.all([platformDb.tenantCatalogValue.findUnique({where:docKey(tenantId,PLAN,run.planId)}),actorFor(tenantId,run.ownerId)])
    if(!planRow||!owner||!canExport(owner,run.definition)||scopeOf(owner)!==run.scope)return null
    const plan=planFrom(planRow)
    if(plan.scope!==run.scope||!plan.recipients.some(recipient=>recipientKey(recipient)===delivery.key))return null
  }else if(!actor||!canRead(actor,run.definition,run.scope)||!run.deliveries.some(row=>row.kind==='member'&&row.value===actor.id&&['ACCEPTED','CAPTURED'].includes(row.status)))return null
  const recordReport=await platformDb.tenantCatalogValue.findUnique({where:docKey(tenantId,REPORT_CENTER_KIND,run.reportId)})
  if(!recordReport)return null
  const report=decode<CenterReport>(recordReport.values)
  return reportSnapshotMatches(report.snapshot,report.hash)&&report.scopeSignature===run.scope?report:null
}
