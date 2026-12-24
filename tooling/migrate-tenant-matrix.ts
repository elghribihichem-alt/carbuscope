import {PrismaClient} from '@prisma/client'
import fs from 'node:fs'
import path from 'node:path'
import {PROFILE_TEMPLATES,ALL_STATIONS} from '../src/lib/tenant/matrix-policy'

const index=process.argv.indexOf('--database'), root=process.cwd()
const target=path.resolve(root,index>=0?process.argv[index+1]:'db/custom.db')
if(!target.startsWith(root+path.sep)||!fs.existsSync(target))throw new Error('Base existante dans le projet requise.')
if(!process.argv.includes('--apply')){console.log('Plan : 3 tables Matrice, 9 profils par tenant, affectations initiales et audit. Aucun reset.');process.exit(0)}
const db=new PrismaClient({datasourceUrl:'file:'+target.replaceAll('\\','/')})
const backup=path.resolve('local-recovery','matrix-backup-'+Date.now()+'.db').replaceAll('\\','/')
try{
 await db.$executeRawUnsafe("VACUUM INTO '"+backup.replaceAll("'","''")+"'")
 await db.$transaction(async tx=>{
  for(const [model,key] of [['ShadowMonthlyStat','month'],['FranchiseContract','reference']]){
   await tx.$executeRawUnsafe(`DROP INDEX IF EXISTS "${model}_${key}_key"`)
   await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "${model}_tenantId_${key}_key" ON "${model}"(tenantId,"${key}")`)
   await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "${model}_unassigned_${key}_key" ON "${model}"("${key}") WHERE tenantId IS NULL`)
  }
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS TenantAccessProfile (id TEXT PRIMARY KEY NOT NULL, tenantId TEXT NOT NULL REFERENCES Brand(id) ON DELETE RESTRICT ON UPDATE CASCADE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', permissions JSONB NOT NULL, stationScope JSONB NOT NULL, isProtected BOOLEAN NOT NULL DEFAULT false, version INTEGER NOT NULL DEFAULT 1, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL)`)
  await tx.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS TenantAccessProfile_tenantId_id_key ON TenantAccessProfile(tenantId,id)')
  await tx.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS TenantAccessProfile_tenantId_name_key ON TenantAccessProfile(tenantId,name)')
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS TenantMemberAccess (userId TEXT PRIMARY KEY NOT NULL REFERENCES User(id) ON DELETE RESTRICT ON UPDATE CASCADE, tenantId TEXT NOT NULL REFERENCES Brand(id) ON DELETE RESTRICT ON UPDATE CASCADE, profileId TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT true, isOwner BOOLEAN NOT NULL DEFAULT false, version INTEGER NOT NULL DEFAULT 1, updatedAt DATETIME NOT NULL, FOREIGN KEY(tenantId,profileId) REFERENCES TenantAccessProfile(tenantId,id) ON DELETE RESTRICT ON UPDATE CASCADE)`)
  await tx.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS TenantMemberAccess_tenantId_idx ON TenantMemberAccess(tenantId)')
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS TenantAccessConfig (tenantId TEXT PRIMARY KEY NOT NULL REFERENCES Brand(id) ON DELETE RESTRICT ON UPDATE CASCADE, disabledModules JSONB NOT NULL, version INTEGER NOT NULL DEFAULT 1, updatedAt DATETIME NOT NULL)`)
  const brands=await tx.brand.findMany({where:{isIndependents:false}})
  let initialized=0
  for(const brand of brands){
   await tx.tenantAccessConfig.upsert({where:{tenantId:brand.id},update:{},create:{tenantId:brand.id,disabledModules:[]}})
   const profiles=new Map<string,string>()
   for(const template of PROFILE_TEMPLATES){
    const profile=await tx.tenantAccessProfile.upsert({where:{tenantId_name:{tenantId:brand.id,name:template.name}},update:{},create:{tenantId:brand.id,name:template.name,description:template.description,permissions:template.permissions,stationScope:ALL_STATIONS,isProtected:template.key==='ADMIN'}})
    profiles.set(template.key,profile.id)
   }
   const users=await tx.user.findMany({where:{tenantId:brand.id,role:{not:'SUPER_ADMIN'}},orderBy:{id:'asc'}})
   const existingOwner=await tx.tenantMemberAccess.findFirst({where:{tenantId:brand.id,isOwner:true}})
   const ownerId=existingOwner?.userId??users.find(user=>user.role==='ADMIN'&&user.active)?.id??users.find(user=>user.active)?.id
   for(const user of users){
    if(await tx.tenantMemberAccess.findUnique({where:{userId:user.id}}))continue
    const isOwner=user.id===ownerId
    const profileId=profiles.get(isOwner?'ADMIN':user.role)??profiles.get('VIEWER')!
    await tx.tenantMemberAccess.create({data:{userId:user.id,tenantId:brand.id,profileId,isOwner}})
    await tx.tenantDataAudit.create({data:{tenantId:brand.id,actorId:'platform-matrix-migration',actorName:'BLACK BARIL',entityType:'MATRIX_MEMBER',entityId:user.id,action:'INITIALIZE',before:{},after:{profileId,isOwner,enabled:true}}})
    initialized++
   }
  }
  console.log(JSON.stringify({tenants:brands.length,initialized}))
 },{timeout:120000})
 console.log(JSON.stringify({ok:true,backup}))
}catch(error){console.error(error instanceof Error?error.message:error);process.exitCode=1}finally{await db.$disconnect()}
