const fs=require('node:fs')
const {parseEnv}=require('node:util')
const {createHash,randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const {PrismaClient}=require('@prisma/client')
const settings={...process.env}
for(const file of ['.env','.env.local'])if(fs.existsSync(file))Object.assign(settings,parseEnv(fs.readFileSync(file,'utf8')))
const name='20261113_shadow_observations_v2'
const sql=fs.readFileSync(`prisma/migrations/${name}/migration.sql`,'utf8')
const checksum=createHash('sha256').update(sql).digest('hex')
const db=new PrismaClient({datasourceUrl:settings.DIRECT_DATABASE_URL,log:[]})
async function run(){
  const result=await db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261113,2)`
    const applied=await tx.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`
    if(applied.length){assert.equal(applied[0].checksum,checksum);return {alreadyApplied:true}}
    const before=await tx.$queryRaw`SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY id)::text) AS fingerprint FROM "ShadowPoint" p`
    const statements=sql.match(/(?:\$\$[\s\S]*?\$\$|[^;])+;/g)
    for(const statement of statements)await tx.$executeRawUnsafe(statement)
    const role='"'+decodeURIComponent(new URL(settings.DATABASE_URL).username).replaceAll('"','""')+'"'
    await tx.$executeRawUnsafe(`GRANT SELECT,INSERT ON "ShadowSiteV2","ShadowObservationV2","ShadowEventV2" TO ${role}`)
    await tx.$executeRawUnsafe(`GRANT UPDATE ON "ShadowObservationV2" TO ${role}`)
    const after=await tx.$queryRaw`SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY id)::text) AS fingerprint FROM "ShadowPoint" p`
    assert.equal(before[0].fingerprint,after[0].fingerprint)
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
    return {applied:true,legacyPointsPreserved:true}
  },{timeout:60000})
  console.log(JSON.stringify(result))
}
run().catch(error=>{console.error(error.code||error.message);process.exitCode=1}).finally(()=>db.$disconnect())
