import {NextResponse} from 'next/server'
import {ZodError} from 'zod'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {mutateMatrix,MatrixConflict} from '@/lib/tenant/matrix-admin'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {MATRIX_MODULES} from '@/lib/tenant/matrix-policy'
import {PLATFORM_MODULE_POLICY} from '@/lib/tenant/platform-module-policy'

export const dynamic='force-dynamic'
export const GET=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser()
 if(!actor?.tenantId)return NextResponse.json({error:'Une session enseigne est requise.'},{status:403})
 const tenantId=actor.tenantId
 const journal=new URL(req.url).searchParams.get('journal')==='tenant'
 const [profiles,members,config,audit]=await Promise.all([
  platformDb.tenantAccessProfile.findMany({where:{tenantId},orderBy:[{isProtected:'desc'},{name:'asc'}]}),
  platformDb.user.findMany({where:{tenantId,role:{not:'SUPER_ADMIN'}},select:{id:true,name:true,email:true,role:true,active:true,matrixMembership:true},orderBy:{name:'asc'}}),
  platformDb.tenantAccessConfig.findUnique({where:{tenantId}}),
  platformDb.tenantDataAudit.findMany({where:{tenantId,...(!journal?{OR:[{entityType:{startsWith:'MATRIX_'}},{entityType:PLATFORM_MODULE_POLICY}]}:{})},orderBy:{createdAt:'desc'},take:50}),
 ])
 // Existing profiles may retain retired module keys. Omit them from editable
 // payloads so saving or duplicating a profile still passes the current schema.
 // The original audit entries remain unchanged.
 const modules=new Set<string>(MATRIX_MODULES.map(([id])=>id))
 const activeProfiles=profiles.map(profile=>({...profile,permissions:Object.fromEntries(Object.entries(profile.permissions as Record<string,unknown>).filter(([id])=>modules.has(id)))}))
 const activeConfig=config?{...config,platformDisabledModules:actor.matrix?.platformDisabledModules??[],disabledModules:Array.isArray(config.disabledModules)?config.disabledModules.filter((id):id is string=>typeof id==='string'&&modules.has(id)):[]}:config
 return NextResponse.json({profiles:activeProfiles,members,config:activeConfig,audit,actorId:actor.id})
})
export const PATCH=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser()
 if(!actor?.tenantId)return NextResponse.json({error:'Une session enseigne est requise.'},{status:403})
 try{return NextResponse.json(await mutateMatrix(platformDb,actor,await req.json()))}
 catch(error){
  if(error instanceof ZodError||error instanceof SyntaxError)return NextResponse.json({error:'Paramètres de Matrice invalides.'},{status:400})
  if(error instanceof MatrixConflict)return NextResponse.json({error:error.message},{status:409})
  if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403})
  if(error&&typeof error==='object'&&'code' in error&&error.code==='P2002')return NextResponse.json({error:'Ce nom de profil existe déjà.'},{status:409})
  throw error
 }
})
