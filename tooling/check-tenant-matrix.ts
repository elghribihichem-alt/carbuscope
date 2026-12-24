import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {PrismaClient} from '@prisma/client'
import {resolveMatrixAccess,stationInScope} from '../src/lib/tenant/matrix'
import {mutateMatrix,MatrixConflict} from '../src/lib/tenant/matrix-admin'
import {allows} from '../src/lib/tenant/matrix-policy'
import {matrixRoutePolicy} from '../src/lib/tenant/matrix-routes'
import type {SessionUser} from '../src/lib/types'

const file=fs.readFileSync('local-recovery/tenant-qa-path.txt','utf8').trim()
if(!file.includes('local-recovery/')&&!file.includes('local-recovery\\'))throw new Error('Copie de recette uniquement.')
const db=new PrismaClient({datasourceUrl:'file:'+file.replaceAll('\\','/')})
const checks:string[]=[]
const actor=(user:any):SessionUser=>({...user,brandName:null,spaces:[],matrix:null})
try{
 const brand=await db.brand.findUniqueOrThrow({where:{slug:'agil'}})
 const owner=await db.tenantMemberAccess.findFirstOrThrow({where:{tenantId:brand.id,isOwner:true},include:{user:true}})
 const admin=actor(owner.user)
 const other=await db.user.findFirstOrThrow({where:{tenantId:brand.id,id:{not:admin.id},role:{not:'SUPER_ADMIN'}}})
 const foreign=await db.tenantAccessProfile.findFirstOrThrow({where:{tenantId:{not:brand.id}}})
 assert.equal(allows(await resolveMatrixAccess(db,admin),'matrix','manage'),true)
 await mutateMatrix(db,admin,{operation:'profile',name:'RECETTE Lecture Tunis',description:'Profil isolé de test',permissions:{stations:['read']},stationScope:{type:'GOVERNORATS',gouvernorats:['Tunis']}})
 let profile=await db.tenantAccessProfile.findUniqueOrThrow({where:{tenantId_name:{tenantId:brand.id,name:'RECETTE Lecture Tunis'}}})
 const membership=await db.tenantMemberAccess.findUniqueOrThrow({where:{userId:other.id}})
 await mutateMatrix(db,admin,{operation:'member',userId:other.id,profileId:profile.id,enabled:true,version:membership.version})
 let access=await resolveMatrixAccess(db,actor(other))
 assert.equal(allows(access,'stations','read'),true);assert.equal(allows(access,'stations','update'),false);assert.equal(allows(access,'media','read'),false)
 assert.equal(stationInScope(access,{gouvernorat:'Tunis'},brand.id),true);assert.equal(stationInScope(access,{gouvernorat:'Sfax'},brand.id),false)
 checks.push('Profil persistant, affectation et consultation limitée à Tunis ; modification et autre module refusés')
 await assert.rejects(()=>mutateMatrix(db,admin,{operation:'member',userId:other.id,profileId:foreign.id,enabled:true,version:membership.version+1}))
 await assert.rejects(()=>mutateMatrix(db,admin,{operation:'member',userId:admin.id,profileId:profile.id,enabled:false,version:owner.version}))
 await assert.rejects(()=>mutateMatrix(db,actor(other),{operation:'modules',disabledModules:['stations'],version:1}))
 checks.push('Profil étranger, modification du garant et gestion par un lecteur refusés')
 await mutateMatrix(db,admin,{operation:'profile',id:profile.id,version:profile.version,name:profile.name,description:'Version suivante',permissions:{stations:['read']},stationScope:{type:'ALL',gouvernorats:[]}})
 await assert.rejects(()=>mutateMatrix(db,admin,{operation:'profile',id:profile.id,version:profile.version,name:profile.name,description:'Version périmée',permissions:{stations:['read']},stationScope:{type:'ALL',gouvernorats:[]}}),MatrixConflict)
 profile=await db.tenantAccessProfile.findUniqueOrThrow({where:{id:profile.id}})
 const config=await db.tenantAccessConfig.findUniqueOrThrow({where:{tenantId:brand.id}})
 await mutateMatrix(db,admin,{operation:'modules',disabledModules:['stations'],version:config.version})
 assert.equal(allows(await resolveMatrixAccess(db,actor(other)),'stations'),false)
 assert.equal(allows(await resolveMatrixAccess(db,admin),'matrix','manage'),true)
 await mutateMatrix(db,admin,{operation:'modules',disabledModules:[],version:config.version+1})
 const latest=await db.tenantMemberAccess.findUniqueOrThrow({where:{userId:other.id}})
 await mutateMatrix(db,admin,{operation:'member',userId:other.id,profileId:profile.id,enabled:false,version:latest.version})
 access=await resolveMatrixAccess(db,actor(other));assert.equal(allows(access,'stations'),false)
 checks.push('Conflit de version détecté ; coupure de module et révocation immédiates ; Matrice toujours récupérable')
 const audits=await db.tenantDataAudit.count({where:{tenantId:brand.id,actorId:admin.id,entityType:{startsWith:'MATRIX_'}}})
 assert.ok(audits>=6)
 assert.equal(await db.station.count(),2985)
 const violations=await db.$queryRawUnsafe<unknown[]>('PRAGMA foreign_key_check');assert.equal(violations.length,0)
 checks.push('Audit transactionnel, référentiel de 2 985 stations préservé et intégrité des clés étrangères')
 let routes=0
 function walk(dir:string){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);if(entry.isDirectory())walk(p);else if(entry.name==='route.ts'){
  const url='/api/'+path.relative('src/app/api',path.dirname(p)).replaceAll('\\','/').replaceAll(/\[[^\]]+\]/g,'sample')
  const body=fs.readFileSync(p,'utf8');for(const match of body.matchAll(/export\s+(?:async\s+function|function|const)\s+(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)\b/g)){
   const policy=matrixRoutePolicy(url.replace(/\/$/,''),match[1]);assert.ok(policy.module||policy.anyOf?.length||policy.public||policy.platform||url==='/api/tenant/access',`${url} ${match[1]} non classifiée`)
   if(!url.startsWith('/api/auth/')&&!url.startsWith('/api/super/'))assert.ok(body.includes('matrix-route-guard')||body.includes('@/lib/shadow-v2/route')&&body.includes('shadowRoute('),`${url} sans garde`)
   routes++
  }
 }}}
 walk('src/app/api')
 assert.equal(matrixRoutePolicy('/api/media/simulations/id/export','GET').action,'export')
 assert.equal(matrixRoutePolicy('/api/tenant/catalog/STATION/id','DELETE').action,'update')
 checks.push(`Classification et garde vérifiées sur ${routes} méthodes API`)
 fs.writeFileSync('local-recovery/matrix-integration-qa.json',JSON.stringify({ok:true,checks,routes},null,2));console.log(JSON.stringify({ok:true,checks}))
}catch(error){console.error(error instanceof Error?error.message:error);process.exitCode=1}finally{await db.$disconnect()}
