// Remplace les axes routiers de DÉMONSTRATION par les axes OSM fusionnés (data/situation/axes-tunisie.geojson).
//
//   node tooling/import-axes-osm.cjs              applique la migration si besoin, sauvegarde, AFFICHE le plan
//   node tooling/import-axes-osm.cjs --appliquer  remplace le contenu de RoadAxis (dans une transaction)
//
// - Trafic (tmj, poids lourds) : NULL. Aucun comptage sourcé n'existe encore ; on n'invente rien.
// - Les 9 axes de démonstration sont sauvegardés en JSON dans local-recovery/ avant suppression.
// - Source portée par chaque axe : « OpenStreetMap (ODbL) · export Overpass AAAA-MM-JJ ».
// Le jour où le référentiel nettoyé (QGIS / Geofabrik ou fournisseur) arrive, ce même script le remplace.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer');
const name='20261214_road_axes_osm',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const TYPE={A:'AUTOROUTE',RN:'RN',RR:'RR',RL:'RL',X:'VOIE_EXPRESS',Z:'VOIE_EXPRESS'};
(async()=>{
  const deja=await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  if(!deja.length){
    await db.$transaction(async tx=>{
      for(const s of sql.split('-- @@').map(v=>v.replace(/^--.*$/gm,'').trim()).filter(Boolean))await tx.$executeRawUnsafe(s);
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
    });
    console.log('Migration RoadAxis appliquée (trafic facultatif, famille, source).');
  }
  const geo=JSON.parse(fs.readFileSync('data/situation/axes-tunisie.geojson','utf8'));
  const sourceDate=geo.exporte?new Date(geo.exporte):null;
  const lignes=geo.features.map(f=>{const p=f.properties;return {id:randomUUID(),code:p.code,name:p.noms?.[0]&&p.noms[0]!==p.code?p.noms[0]:`${p.classe} ${p.code}`,type:TYPE[p.famille]??p.famille,famille:p.famille,
    segments:f.geometry.coordinates,source:p.source,sourceDate,lengthKm:p.longueurChausseeKm??null}});
  const actuels=await db.$queryRaw`SELECT id,code,name,type,tmj,"heavyVehiclePct",segments FROM "RoadAxis"`;
  const dossier='local-recovery';fs.mkdirSync(dossier,{recursive:true});
  const sauvegarde=path.join(dossier,`roadaxis-avant-import-${new Date().toISOString().slice(0,10)}.json`);
  if(!fs.existsSync(sauvegarde))fs.writeFileSync(sauvegarde,JSON.stringify(actuels,null,1));
  const parFam={};for(const l of lignes)parFam[l.famille]=(parFam[l.famille]||0)+1;
  console.log(JSON.stringify({axes_actuels:actuels.length,axes_actuels_codes:actuels.map(a=>a.code).join(' '),axes_osm:lignes.length,parFamille:parFam,trafic:'NULL (non disponible)',sauvegarde},null,1));
  if(!appliquer){console.log('Rien n’est remplacé. Relancez avec --appliquer.');return}
  await db.$transaction(async tx=>{
    await tx.$executeRaw`DELETE FROM "RoadAxis"`;
    for(const l of lignes)await tx.$executeRaw`INSERT INTO "RoadAxis" (id,code,name,type,tmj,"heavyVehiclePct",segments,famille,source,"sourceDate","lengthKm") VALUES (${l.id},${l.code},${l.name},${l.type},NULL,NULL,${JSON.stringify(l.segments)}::jsonb,${l.famille},${l.source},${l.sourceDate},${l.lengthKm})`;
  },{timeout:120000});
  console.log(`${lignes.length} axes OSM enregistrés. Les ${actuels.length} axes de démonstration sont sauvegardés dans ${sauvegarde}.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
