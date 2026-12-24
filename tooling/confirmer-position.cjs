// Confirmation sur le terrain de la position LIVRÉE d'une station (le super-administrateur l'a vérifiée).
//
//   node tooling/confirmer-position.cjs --code=TOTAL_TN111S2260              affiche, n'écrit rien
//   node tooling/confirmer-position.cjs --code=TOTAL_TN111S2260 --appliquer
//
// Effet : la délégation est recalculée par la position (polygone officiel), territoryCheck = CONFIRMEE_TERRAIN.
// La station sort des « positions approximatives » et revient dans les calculs de distance.
// Les coordonnées et les noms livrés ne sont pas modifiés. Plusieurs --code=… possibles.
const fs=require('node:fs'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const codes=process.argv.filter(a=>a.startsWith('--code=')).map(a=>a.slice(7)).filter(Boolean),appliquer=process.argv.includes('--appliquer');
(async()=>{
  if(!codes.length){console.error('Indiquez au moins une station : --code=…');process.exitCode=1;return}
  for(const code of codes){
    const [r]=await db.$queryRaw`
      WITH ds AS (SELECT id FROM "AdministrativeDataset" WHERE active LIMIT 1)
      SELECT s.id,s.code,s.name,s.lat,s.lng,s."territoryCheck" AS avant_check,s."delegationCode" AS avant_code,
        av.name AS avant_nom,d.code AS del_code,d.name AS del_name,d."parentCode" AS gov_code,g.name AS gov_name
      FROM "Station" s
      LEFT JOIN LATERAL (SELECT a.code,a.name,a."parentCode" FROM "AdministrativeArea" a,ds WHERE a."datasetId"=ds.id AND a.level='delegation' AND s.location IS NOT NULL
        AND (ST_Covers(a.geometry,s.location::geometry) OR ST_DWithin(a.geometry::geography,s.location,2000))
        ORDER BY ST_Covers(a.geometry,s.location::geometry) DESC, ST_Distance(a.geometry::geography,s.location) LIMIT 1) d ON true
      LEFT JOIN "AdministrativeArea" g ON g."datasetId"=(SELECT id FROM ds) AND g.code=d."parentCode"
      LEFT JOIN "AdministrativeArea" av ON av."datasetId"=(SELECT id FROM ds) AND av.code=s."delegationCode"
      WHERE s.code=${code}`;
    if(!r){console.log(`${code} : station introuvable.`);continue}
    if(!r.del_code){console.log(`${code} : aucune délégation à 2 km de la position livrée, rien n'est confirmé.`);continue}
    console.log(`${r.code} « ${r.name} » (${r.lat}, ${r.lng})\n  avant : ${r.avant_check??'-'} · ${r.avant_nom??r.avant_code??'-'}\n  après : CONFIRMEE_TERRAIN · ${r.del_name} (${r.gov_name})`);
    if(appliquer)await db.$executeRaw`UPDATE "Station" SET "territoryCheck"='CONFIRMEE_TERRAIN',"delegationCode"=${r.del_code},"governorateCode"=${r.gov_code} WHERE id=${r.id}`;
  }
  console.log(appliquer?'Enregistré. Coordonnées et noms livrés inchangés.':'Rien n’est écrit. Relancez avec --appliquer.');
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
