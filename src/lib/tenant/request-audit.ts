import {randomUUID} from 'node:crypto'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'

/** Metadata only: never persist cookies, request/response bodies or capability URLs. */
export async function auditRequest(actor:SessionUser|null,req:Request,run:()=>Promise<Response>):Promise<Response>{
 if(!actor?.tenantId||actor.role==='SUPER_ADMIN')return run()
 const id=randomUUID(),start=Date.now(),url=new URL(req.url)
 const path=url.pathname.replace(/\/share\/[^/]+/g,'/share/[capability]')
 const key={tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType:'API_REQUEST',entityId:id}
 await platformDb.tenantDataAudit.create({data:{...key,action:'STARTED',before:{},after:{method:req.method,path}}})
 let response:Response
 try{response=await run()}catch(error){
  await platformDb.tenantDataAudit.create({data:{...key,action:'FAILED',before:{},after:{method:req.method,path,status:500,durationMs:Date.now()-start}}})
  throw error
 }
 await platformDb.tenantDataAudit.create({data:{...key,action:response.status>=500?'FAILED':response.status>=400?'REFUSED':'SUCCEEDED',before:{},after:{method:req.method,path,status:response.status,durationMs:Date.now()-start}}})
 response.headers.set('X-Black-Baril-Request-Id',id)
 return response
}
