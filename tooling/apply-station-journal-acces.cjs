// Migration 20261213b_station_journal_runtime_access : donne au rôle d'exécution
// (utilisateur de DATABASE_URL) le droit de lire et d'ajouter des événements au journal.
// Aucun droit de modification ni de suppression : le journal reste append-only.
// Idempotent. Usage : node tooling/apply-station-journal-acces.cjs
const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const name='20261213b_station_journal_runtime_access',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const role='"'+decodeURIComponent(new URL(env.DATABASE_URL).username).replaceAll('"','""')+'"';
const owner=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL}),app=new PrismaClient({datasourceUrl:env.DATABASE_URL});
(async()=>{
  const applied=await owner.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  if(applied.length){if(applied[0].checksum!==checksum)throw Error('Empreinte de migration différente')}
  else await owner.$transaction(async tx=>{
    const statement=sql.replace(/^--.*$/gm,'').trim().replace(':role',role);
    await tx.$executeRawUnsafe(statement);
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
  });
  // Vérification avec le rôle de l'application : lecture possible, modification refusée.
  const n=await app.stationEvent.count();
  let modificationRefusee=false;try{await app.$executeRaw`UPDATE "StationEvent" SET note=note WHERE false`}catch{modificationRefusee=true}
  console.log(JSON.stringify({appliquee:!applied.length,dejaAppliquee:Boolean(applied.length),role:role.replaceAll('"',''),lectureApplication:'ok',evenements:n,modificationRefusee}));
})().catch(e=>{console.error((e.code??'')+' '+e.message);process.exitCode=1}).finally(async()=>{await owner.$disconnect();await app.$disconnect()});
