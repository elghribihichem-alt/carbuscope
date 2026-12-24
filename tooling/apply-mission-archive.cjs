const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const name='20261028_mission_draft_archive',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex'),db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL});
(async()=>{const applied=await db.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;if(applied.length){if(applied[0].checksum!==checksum)throw Error('Migration checksum mismatch');console.log(JSON.stringify({alreadyApplied:true}));return}
 await db.$transaction(async tx=>{const before=await tx.$queryRaw`SELECT md5(coalesce(jsonb_agg(to_jsonb(c) ORDER BY id)::text,'[]')) AS fingerprint FROM "MissionCampaignV2" c`;
 for(const statement of sql.split(';').map(v=>v.trim()).filter(Boolean))await tx.$executeRawUnsafe(statement);
 const after=await tx.$queryRaw`SELECT md5(coalesce(jsonb_agg(to_jsonb(c) ORDER BY id)::text,'[]')) AS fingerprint FROM "MissionCampaignV2" c`;if(before[0].fingerprint!==after[0].fingerprint)throw Error('Campaign data changed');
 await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
 },{timeout:15000});console.log(JSON.stringify({applied:true,unchangedCampaigns:true,migration:name}));
})().catch(e=>{console.error(e.code??e.errorCode??'Migration failed');process.exitCode=1}).finally(()=>db.$disconnect());
