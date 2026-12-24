import {Prisma,PrismaClient} from '@prisma/client'
import fs from 'node:fs'
import path from 'node:path'

const root=process.cwd()
const argument=process.argv.indexOf('--database')
const target=path.resolve(root,argument>=0?process.argv[argument+1]:'db/custom.db')
if(!target.startsWith(root+path.sep)||!fs.existsSync(target))throw new Error('Base existante dans le projet requise.')
const source=fs.readFileSync('src/lib/tenant/models.ts','utf8')
const names=JSON.parse(source.match(/TENANT_PRIVATE_MODELS = ([\s\S]*?) as const/)[1])
if(!process.argv.includes('--apply')){console.log(JSON.stringify({plan:'Colonnes tenantId, rattachements prouvés, tables de personnalisation et audit',models:names.length,database:target}));process.exit(0)}
const db=new PrismaClient({datasourceUrl:'file:'+target.replaceAll('\\','/')})
fs.mkdirSync('local-recovery',{recursive:true})
const backup=path.resolve('local-recovery','tenant-backup-'+Date.now()+'.db').replaceAll('\\','/')
await db.$executeRawUnsafe("VACUUM INTO '"+backup.replaceAll("'","''")+"'")
try {
 await db.$transaction(async tx=>{
  const userColumns=await tx.$queryRawUnsafe('PRAGMA table_info("User")')
  if(!userColumns.some(column=>column.name==='tenantId'))await tx.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN "tenantId" TEXT REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE')
  await tx.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "User_tenantId_idx" ON "User"("tenantId")')
  await tx.$executeRawUnsafe('UPDATE "User" SET tenantId=(SELECT id FROM "Brand" WHERE slug="User".brandSlug) WHERE tenantId IS NULL AND brandSlug IS NOT NULL')
  for(const name of names){
   const cols=await tx.$queryRawUnsafe('PRAGMA table_info("'+name+'")')
   if(!cols.some(col=>col.name==='tenantId'))await tx.$executeRawUnsafe('ALTER TABLE "'+name+'" ADD COLUMN "tenantId" TEXT REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE')
   await tx.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "'+name+'_tenantId_idx" ON "'+name+'"("tenantId")')
   if(cols.some(col=>col.name==='brandSlug'))await tx.$executeRawUnsafe('UPDATE "'+name+'" SET "tenantId"=(SELECT "id" FROM "Brand" WHERE "slug"="'+name+'"."brandSlug") WHERE "tenantId" IS NULL')
  }
  for(const [model,column,userKey] of [['MediaMemberSetting','userId','id'],['MediaSavedFilter','userEmail','email']]){
   await tx.$executeRawUnsafe('UPDATE "'+model+'" SET "tenantId"=(SELECT b.id FROM "User" u JOIN "Brand" b ON b.slug=u.brandSlug WHERE u."'+userKey+'"="'+model+'"."'+column+'") WHERE "tenantId" IS NULL')
  }
  for(const [child,parent,fk] of [['MissionTask','Mission','missionId'],['VisitReport','FieldAgent','agentId'],['ShadowPointUpdate','ShadowPoint','pointId'],['MediaShareLink','MediaSimulation','simulationId'],['HubService','MobilityHub','hubId'],['HubVehicle','MobilityHub','hubId'],['HubIntervention','MobilityHub','hubId'],['HubConversion','MobilityHub','hubId'],['HubSetting','MobilityHub','hubId']]){
   await tx.$executeRawUnsafe('UPDATE "'+child+'" SET "tenantId"=(SELECT "tenantId" FROM "'+parent+'" WHERE "id"="'+child+'"."'+fk+'") WHERE "tenantId" IS NULL')
  }
  for(const [model,key] of [['FieldAgent','code'],['ShadowPoint','code'],['MobilityHub','code'],['HubVehicle','plate']]){
    await tx.$executeRawUnsafe('DROP INDEX IF EXISTS "'+model+'_'+key+'_key"')
    await tx.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "'+model+'_tenantId_'+key+'_key" ON "'+model+'"("tenantId","'+key+'")')
    await tx.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "'+model+'_unassigned_'+key+'_key" ON "'+model+'"("'+key+'") WHERE tenantId IS NULL')
  }
  // Rows with inconsistent historical parent ownership stay quarantined.
  for(let pass=0;pass<4;pass++)for(const model of Prisma.dmmf.datamodel.models.filter(model=>names.includes(model.name))){
    for(const field of model.fields.filter(field=>field.kind==='object'&&names.includes(field.type)&&field.relationFromFields?.length)){
      const keys=field.relationFromFields
      const present=keys.map(key=>'c."'+key+'" IS NOT NULL').join(' AND ')
      const joins=keys.map((key,index)=>'p."'+field.relationToFields[index]+'"=c."'+key+'"').join(' AND ')
      await tx.$executeRawUnsafe('UPDATE "'+model.name+'" AS c SET "tenantId"=NULL WHERE c.tenantId IS NOT NULL AND '+present+' AND NOT EXISTS (SELECT 1 FROM "'+field.type+'" p WHERE '+joins+' AND p.tenantId=c.tenantId)')
    }
  }
  await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "TenantCatalogValue" ("tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "entityType" TEXT NOT NULL, "entityId" TEXT NOT NULL, "kind" TEXT NOT NULL DEFAULT \'OVERRIDE\', "values" JSONB NOT NULL, "version" INTEGER NOT NULL DEFAULT 1, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL, PRIMARY KEY ("tenantId","entityType","entityId"))')
  await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "TenantDataAudit" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "actorId" TEXT NOT NULL, "actorName" TEXT NOT NULL, "entityType" TEXT NOT NULL, "entityId" TEXT NOT NULL, "action" TEXT NOT NULL, "before" JSONB NOT NULL, "after" JSONB NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)')
  await tx.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "TenantDataAudit_tenantId_entityType_entityId_createdAt_idx" ON "TenantDataAudit"("tenantId","entityType","entityId","createdAt")')
  for(const op of ['UPDATE','DELETE'])await tx.$executeRawUnsafe('CREATE TRIGGER IF NOT EXISTS "TenantDataAudit_no_'+op.toLowerCase()+'" BEFORE '+op+' ON "TenantDataAudit" BEGIN SELECT RAISE(ABORT, \'Tenant audit is append-only\'); END')
 },{timeout:60000})
 const unassigned={};for(const name of names){const rows=await db.$queryRawUnsafe('SELECT COUNT(*) AS count FROM "'+name+'" WHERE tenantId IS NULL');unassigned[name]=Number(rows[0].count)}
 const result={ok:true,backup,models:names.length,unassigned};fs.writeFileSync('local-recovery/tenant-migration-'+Date.now()+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result))
} finally {await db.$disconnect()}
