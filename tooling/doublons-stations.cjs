// Doublons probables du référentiel des stations. LECTURE SEULE : rien n'est modifié.
//
//   node tooling/doublons-stations.cjs            paires à moins de 300 m + groupes aux coordonnées identiques
//   node tooling/doublons-stations.cjs --rayon=500
//
// Deux familles, à trancher une par une (rien n'est fusionné automatiquement) :
//   - COORDONNEES_IDENTIQUES : plusieurs stations sur le même point exact. Le plus souvent, une
//     géolocalisation par défaut (centre de ville) : stations distinctes, positions à reprendre.
//   - PROCHES : deux stations à moins du rayon. Même enseigne + noms voisins = doublon probable ;
//     enseignes différentes = souvent deux stations réelles face à face.
// Un CSV complet est écrit dans local-recovery/.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const rayon=Number((process.argv.find(a=>a.startsWith('--rayon='))||'').split('=')[1])||300;
const norm=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const ressemblance=(a,b)=>{const A=new Set(norm(a).split(' ').filter(m=>m.length>2)),B=new Set(norm(b).split(' ').filter(m=>m.length>2));if(!A.size||!B.size)return 0;let c=0;for(const m of A)if(B.has(m))c++;return c/Math.min(A.size,B.size)};
const csv=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
(async()=>{
  const identiques=await db.$queryRaw`
    SELECT round(s.lat::numeric,6) AS lat, round(s.lng::numeric,6) AS lng, count(*)::int AS n,
      string_agg(s.code||' · '||coalesce(b.name,'?')||' · '||s.name||' · '||coalesce(s."delegationCode",'-'), ' | ' ORDER BY s.code) AS stations
    FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId"
    GROUP BY 1,2 HAVING count(*)>1 ORDER BY n DESC, lat`;
  const paires=await db.$queryRaw`
    SELECT a.code AS code_a, b.code AS code_b, ba.name AS enseigne_a, bb.name AS enseigne_b, a.name AS nom_a, b.name AS nom_b,
      a.address AS adresse_a, b.address AS adresse_b, a.status AS statut_a, b.status AS statut_b,
      coalesce(a."delegationCode",'-') AS delegation_a, coalesce(b."delegationCode",'-') AS delegation_b,
      round(ST_Distance(a.location,b.location)::numeric,0)::int AS metres
    FROM "Station" a JOIN "Station" b ON a.id<b.id AND ST_DWithin(a.location,b.location,${rayon})
    LEFT JOIN "Brand" ba ON ba.id=a."brandId" LEFT JOIN "Brand" bb ON bb.id=b."brandId"
    WHERE a.location IS NOT NULL AND b.location IS NOT NULL AND NOT (a.lat=b.lat AND a.lng=b.lng)
    ORDER BY (a."brandId" IS NOT DISTINCT FROM b."brandId") DESC, metres ASC`;
  const qualifiees=paires.map(p=>{const meme=p.enseigne_a===p.enseigne_b,r=ressemblance(p.nom_a+' '+p.adresse_a,p.nom_b+' '+p.adresse_b);
    return {...p,meme_enseigne:meme?'oui':'non',ressemblance:Math.round(r*100),verdict:meme&&(p.metres<=150||r>=0.5)?'DOUBLON_PROBABLE':meme?'A_VERIFIER':'FACE_A_FACE'}});
  const bilan={rayon_m:rayon,points_identiques:identiques.length,stations_sur_points_identiques:identiques.reduce((t,g)=>t+g.n,0),
    paires_proches:qualifiees.length,doublons_probables:qualifiees.filter(p=>p.verdict==='DOUBLON_PROBABLE').length,
    meme_enseigne_a_verifier:qualifiees.filter(p=>p.verdict==='A_VERIFIER').length,face_a_face:qualifiees.filter(p=>p.verdict==='FACE_A_FACE').length};
  console.log(JSON.stringify(bilan,null,1));
  console.log('\n== Coordonnées identiques ==');for(const g of identiques)console.log(`${g.n} × (${g.lat}, ${g.lng})  ${g.stations}`);
  console.log('\n== Même enseigne, proches ==');for(const p of qualifiees.filter(p=>p.verdict!=='FACE_A_FACE'))
    console.log(`${p.verdict.padEnd(17)} ${String(p.metres).padStart(4)} m  ${p.code_a} « ${p.nom_a} » ↔ ${p.code_b} « ${p.nom_b} »  (${p.enseigne_a}, noms ${p.ressemblance} %)`);
  const dossier='local-recovery';fs.mkdirSync(dossier,{recursive:true});
  const fichier=path.join(dossier,`doublons-stations-${new Date().toISOString().slice(0,10)}.csv`);
  const cols=['verdict','metres','meme_enseigne','ressemblance','code_a','enseigne_a','nom_a','adresse_a','statut_a','delegation_a','code_b','enseigne_b','nom_b','adresse_b','statut_b','delegation_b'];
  const lignes=[cols.join(';'),...qualifiees.map(p=>cols.map(c=>csv(p[c])).join(';')),'',['IDENTIQUES','n','lat','lng','stations'].join(';'),...identiques.map(g=>['IDENTIQUES',g.n,g.lat,g.lng,csv(g.stations)].join(';'))];
  fs.writeFileSync(fichier,'﻿'+lignes.join('\n'),'utf8');
  console.log(`\nRapport : ${fichier}\nAucune station n'a été modifiée.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
