// Mission Builder, lot 1 : applique la migration 20261216_mission_builder_terrain (5 nouvelles tables, rien de modifié ailleurs).
//   node tooling/apply-mission-builder-lot1.cjs              vérifie et affiche ce qui sera fait
//   node tooling/apply-mission-builder-lot1.cjs --appliquer  applique (transaction unique), puis : npm run db:generate
const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer');
const name='20261216_mission_builder_terrain',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const TABLES=['TerrainBureau','TerrainLienInscription','TerrainControleur','TerrainAcces','TerrainAffectation'];
(async()=>{
  const deja=await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  const existantes=await db.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY(${TABLES})`;
  if(deja.length){console.log('Migration déjà appliquée. Tables présentes :',existantes.map(t=>t.table_name).join(', '));return}
  if(existantes.length){console.log('ARRÊT : des tables du lot 1 existent déjà sans migration enregistrée :',existantes.map(t=>t.table_name).join(', '));process.exitCode=1;return}
  const etapes=sql.split('-- @@').map(v=>v.replace(/^--.*$/gm,'').trim()).filter(Boolean);
  console.log(`Migration ${name} : ${etapes.length} instructions, tables créées : ${TABLES.join(', ')}.`);
  if(!appliquer){console.log('Aucune écriture. Relancez avec --appliquer.');return}
  await db.$transaction(async tx=>{
    for(const s of etapes)await tx.$executeRawUnsafe(s);
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
  });
  console.log('Migration appliquée. Lancez maintenant : npm run db:generate');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
