// Codes territoriaux officiels des stations, par la position (PostGIS), et rapport de concordance.
//
//   node tooling/codes-territoriaux.cjs              applique la migration des colonnes si besoin, puis
//                                                    AFFICHE le résultat sans rien écrire sur les stations
//   node tooling/codes-territoriaux.cjs --appliquer  écrit governorateCode, delegationCode et territoryCheck
//
// Règles :
//   - la délégation est celle dont le polygone (référentiel administratif actif) contient la station ;
//   - pour un point sur la côte ou une frontière, le polygone le plus proche à moins de 2 km ;
//   - territoryCheck : CONCORDANT (nom du fichier = polygone), NOM_DIFFERENT (la position dit une autre
//     délégation : à vérifier), HORS_TERRITOIRE (aucun polygone à 2 km : coordonnées fausses).
//   - les noms de gouvernorat et de délégation livrés ne sont jamais réécrits : seuls les codes s'ajoutent.
// Un rapport CSV des discordances est écrit dans local-recovery/.
// Les stations déjà classées POSITION_* par tooling/positions-par-defaut.cjs ne sont jamais réécrites.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const name='20261213c_station_territory_codes',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const owner=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer');
const cle=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[-'’]/g,' ').trim().toLowerCase().replace(/\s+/g,' ');
(async()=>{
  // 1. Migration (idempotente)
  const deja=await owner.$queryRaw`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  if(!deja.length){
    await owner.$transaction(async tx=>{
      for(const s of sql.split('-- @@').map(v=>v.replace(/^--.*$/gm,'').trim()).filter(Boolean))await tx.$executeRawUnsafe(s);
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
    });
    console.log('Migration des colonnes appliquée.');
  }
  // 2. Rattachement spatial
  const lignes=await owner.$queryRaw`
    WITH ds AS (SELECT id FROM "AdministrativeDataset" WHERE active LIMIT 1)
    SELECT s.id, s.code, s.gouvernorat, s.delegation, d.code AS del_code, d.name AS del_name, d."parentCode" AS gov_code, g.name AS gov_name, d.methode
    FROM "Station" s
    LEFT JOIN LATERAL (
      SELECT a.code, a.name, a."parentCode", CASE WHEN ST_Covers(a.geometry, s.location::geometry) THEN 'DANS' ELSE 'PROCHE' END AS methode
      FROM "AdministrativeArea" a, ds
      WHERE a."datasetId"=ds.id AND a.level='delegation' AND s.location IS NOT NULL
        AND (ST_Covers(a.geometry, s.location::geometry) OR ST_DWithin(a.geometry::geography, s.location, 2000))
      ORDER BY ST_Covers(a.geometry, s.location::geometry) DESC, ST_Distance(a.geometry::geography, s.location) ASC
      LIMIT 1) d ON true
    LEFT JOIN "AdministrativeArea" g ON g."datasetId"=(SELECT id FROM ds) AND g.level='governorate' AND g.code=d."parentCode"
    ORDER BY s.code`;
  const bilan={CONCORDANT:0,NOM_DIFFERENT:0,HORS_TERRITOIRE:0},ecarts=[];
  for(const l of lignes){
    l.check=!l.del_code?'HORS_TERRITOIRE':cle(l.delegation)===cle(l.del_name)?'CONCORDANT':'NOM_DIFFERENT';
    bilan[l.check]++;
    if(l.check!=='CONCORDANT')ecarts.push(l);
  }
  console.log(JSON.stringify({stations:lignes.length,...bilan},null,1));
  for(const l of ecarts.slice(0,25))console.log(`${l.code.padEnd(18)} ${l.check.padEnd(16)} fichier : ${(l.delegation||'—')} (${l.gouvernorat})  →  position : ${l.del_name??'aucun polygone à 2 km'}${l.gov_name?` (${l.gov_name})`:''}${l.methode==='PROCHE'?' [hors polygone, < 2 km]':''}`);
  if(ecarts.length>25)console.log(`… ${ecarts.length-25} autre(s) dans le rapport CSV.`);
  const csv=['code;check;gouvernorat_fichier;delegation_fichier;delegation_position;gouvernorat_position;code_delegation;methode',...ecarts.map(l=>[l.code,l.check,l.gouvernorat,l.delegation,l.del_name??'',l.gov_name??'',l.del_code??'',l.methode??''].map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(';'))].join('\r\n');
  fs.mkdirSync('local-recovery',{recursive:true});
  const fichier=path.join('local-recovery',`codes-territoriaux-ecarts-${new Date().toISOString().slice(0,10)}.csv`);
  fs.writeFileSync(fichier,'﻿'+csv);console.log('Rapport des écarts : '+fichier);
  // 3. Écriture
  if(!appliquer){console.log('Rien n’est écrit sur les stations. Relancez avec --appliquer pour enregistrer les codes.');return}
  let n=0;
  for(const l of lignes){await owner.$executeRaw`UPDATE "Station" SET "governorateCode"=${l.gov_code??null},"delegationCode"=${l.del_code??null},"territoryCheck"=${l.check} WHERE id=${l.id} AND coalesce("territoryCheck",'') NOT LIKE 'POSITION_%' AND coalesce("territoryCheck",'')<>'CONFIRMEE_TERRAIN'`;n++}
  console.log(`${n} station(s) mises à jour (codes et contrôle). Les noms livrés sont inchangés.`);
})().catch(e=>{console.error((e.code??'')+' '+e.message);process.exitCode=1}).finally(()=>owner.$disconnect());
