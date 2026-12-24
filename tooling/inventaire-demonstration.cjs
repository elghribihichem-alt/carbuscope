// Inventaire des tables encore remplies par le jeu de DÉMONSTRATION (prisma/seed.ts). LECTURE SEULE.
//   node tooling/inventaire-demonstration.cjs
// Le seed a créé des valeurs inventées (TMJ des axes, projets d'infrastructure, mouvements de marché, parc auto
// par gouvernorat…). Ce script dit combien de lignes restent et en montre un échantillon, pour décider quoi purger.
const fs=require('node:fs'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
(async()=>{
  const t=async(nom,f)=>{try{return [nom,await f()]}catch(e){return [nom,'erreur : '+e.message.split('\n').pop()]}};
  const res=await Promise.all([
    t('RoadAxis',async()=>({lignes:await db.roadAxis.count(),echantillon:(await db.roadAxis.findMany({take:12,select:{code:true,name:true,tmj:true,heavyVehiclePct:true}})).map(r=>`${r.code} · ${r.name} · TMJ ${r.tmj} · PL ${r.heavyVehiclePct} %`)})),
    t('InfraProject',async()=>({lignes:await db.infraProject.count(),echantillon:(await db.infraProject.findMany({take:5,select:{name:true}})).map(r=>r.name)})),
    t('Movement',async()=>({lignes:await db.movement.count()})),
    t('GovernoratStat',async()=>({lignes:await db.governoratStat.count(),echantillon:(await db.governoratStat.findMany({take:4})).map(r=>`${r.name} · parc ${r.vehicles} · motorisation ${r.motorizationRate} · âge ${r.avgFleetAge}`)})),
    t('Alert',async()=>({lignes:await db.alert.count()})),
    t('Report',async()=>({lignes:await db.report.count()})),
  ]);
  for(const [nom,v] of res)console.log(nom.padEnd(16),JSON.stringify(v,null,1));
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
