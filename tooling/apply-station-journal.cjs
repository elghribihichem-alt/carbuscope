// Applique la migration 20261213_station_journal (journal d'état des stations).
// Ajout pur : crée la table StationEvent, ses index et un trigger qui interdit la modification d'une ligne.
// Idempotent : si la migration est déjà enregistrée avec la même empreinte, ne fait rien.
// Usage : node tooling/apply-station-journal.cjs
const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const name='20261213_station_journal',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
(async()=>{
  const applied=await db.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  if(applied.length){if(applied[0].checksum!==checksum)throw Error('Empreinte de migration différente');console.log(JSON.stringify({dejaAppliquee:true,migration:name}));return}
  const stations=await db.$queryRaw`SELECT count(*)::int AS n FROM "Station"`;
  await db.$transaction(async tx=>{
    for(const statement of sql.split('-- @@').map(v=>v.replace(/^--.*$/gm,'').trim()).filter(Boolean))await tx.$executeRawUnsafe(statement);
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
  },{timeout:15000});
  const apres=await db.$queryRaw`SELECT count(*)::int AS n FROM "Station"`;
  if(apres[0].n!==stations[0].n)throw Error('Le nombre de stations a changé : vérifier immédiatement');
  console.log(JSON.stringify({appliquee:true,migration:name,stationsInchangees:apres[0].n}));
})().catch(e=>{console.error(e.message??e);process.exitCode=1}).finally(()=>db.$disconnect());
