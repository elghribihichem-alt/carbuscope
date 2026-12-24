// Diagnostic du journal d'état : migration enregistrée ? table et trigger présents ? lecture possible ?
// Lecture seule. Usage : node tooling/verifier-journal.cjs
const fs=require('node:fs'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
(async()=>{
  const out={};
  out.migration=(await db.$queryRaw`SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE migration_name='20261213_station_journal'`).map(r=>({nom:r.migration_name,terminee:Boolean(r.finished_at)}));
  out.table=(await db.$queryRaw`SELECT to_regclass('"StationEvent"')::text AS t`)[0].t;
  out.trigger=(await db.$queryRaw`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='StationEvent_immuable'`)[0].n;
  try{out.evenements=await db.stationEvent.count()}catch(e){out.erreurClient=(e.code??'')+' '+String(e.message).split('\n').filter(Boolean).slice(-2).join(' ')}
  out.exempleStation=(await db.$queryRaw`SELECT id FROM "Station" ORDER BY id LIMIT 1`)[0]?.id;
  console.log(JSON.stringify(out,null,2));
})().catch(e=>{console.error((e.code??'')+' '+e.message);process.exitCode=1}).finally(()=>db.$disconnect());
