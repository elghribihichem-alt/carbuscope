// Équivalences anciens codes (GP, P, MC, C) → nouveaux codes (RN, RR, RL), DÉDUITES DES DONNÉES. LECTURE SEULE.
//
//   node tooling/axes-equivalences.cjs            (lit data/situation/axes-tunisie.geojson et les stations du socle)
//
// Méthode : pour chaque station à position livrée fiable (pas POSITION_*), on lit les codes routiers écrits
// dans son adresse ou son nom (« GP 3 », « P13 », « MC 37 », « C27 », « Autoroute A1 PK72 »), puis on cherche
// les axes OSM à moins de 300 m. Un ancien code dont les stations tombent toujours sur le même axe nouveau
// donne une équivalence solide ; un code partagé entre plusieurs axes reste à trancher par toi.
// Sortie : tableau des équivalences + bilan de couverture (stations à 100 m / 500 m d'un axe) + CSV.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const axes=JSON.parse(fs.readFileSync('data/situation/axes-tunisie.geojson','utf8')).features;
const RAYON=300;
const segM=(p,a,b)=>{const k=Math.cos(p[1]*Math.PI/180)*111320,K=110540,ax=a[0]*k,ay=a[1]*K,bx=b[0]*k,by=b[1]*K,px=p[0]*k,py=p[1]*K,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;let t=l?((px-ax)*dx+(py-ay)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
// boîtes englobantes par ligne pour aller vite
const index=axes.flatMap(f=>f.geometry.coordinates.map(l=>{let o=1e9,s=1e9,e=-1e9,n=-1e9;for(const [x,y] of l){o=Math.min(o,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}return {code:f.properties.code,l,o,s,e,n}}));
function axesProches(lng,lat,rayon){const m=rayon/90000,res=new Map();
  for(const L of index){if(lng<L.o-m||lng>L.e+m||lat<L.s-m||lat>L.n+m)continue;
    for(let i=1;i<L.l.length;i++){const d=segM([lng,lat],L.l[i-1],L.l[i]);if(d<=rayon&&(!res.has(L.code)||d<res.get(L.code)))res.set(L.code,d)}}
  return [...res].sort((a,b)=>a[1]-b[1])}
const ANCIENS=/\b(GP|MC|RVE|P|C|A|RN|RR|RL)\s*\.?\s*(\d{1,3})\b/gi;
const norm=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
(async()=>{
  const stations=await db.$queryRaw`SELECT s.code,s.name,s.address,s.lat,s.lng,s."territoryCheck",coalesce(b.name,'?') AS enseigne FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId" WHERE s.lat IS NOT NULL`;
  const fiables=stations.filter(s=>!String(s.territoryCheck??'').startsWith('POSITION_'));
  const tally=new Map(),lignes=[];let a100=0,a500=0;
  for(const s of fiables){
    const proches=axesProches(s.lng,s.lat,500);
    if(proches.length&&proches[0][1]<=100)a100++;if(proches.length)a500++;
    const texte=norm(s.address+' '+s.name).replace(/AUTOROUTE\s+/g,'A');
    const cites=[...new Set([...texte.matchAll(ANCIENS)].map(m=>m[1].toUpperCase()+m[2]))].filter(c=>!/^P\d$/.test(c)||/\bP\s*\d/.test(texte));
    const dans=proches.filter(p=>p[1]<=RAYON);
    for(const c of cites){
      const t=tally.get(c)??{stations:0,sansAxe:0,axes:{}};t.stations++;
      if(!dans.length)t.sansAxe++;else{const best=dans[0][0];t.axes[best]=(t.axes[best]||0)+1}
      tally.set(c,t);
      lignes.push({ancien:c,code:s.code,enseigne:s.enseigne,nom:s.name,adresse:s.address,axeLePlusProche:dans[0]?.[0]??'',distanceM:dans[0]?Math.round(dans[0][1]):'',autresAxes:dans.slice(1,4).map(p=>p[0]+' '+Math.round(p[1])+' m').join(' / ')});
    }
  }
  const ordre=c=>{const m=c.match(/^([A-Z]+)(\d+)/);return ['A','GP','P','RN','MC','RR','C','RL','RVE'].indexOf(m[1])*1000+(+m[2])};
  console.log(JSON.stringify({stations_position_fiable:fiables.length,a_100m_d_un_axe:a100,a_500m_d_un_axe:a500,axes_disponibles:axes.length},null,1));
  console.log('\nAncien code  stations  →  axe OSM le plus proche (à 300 m)                 verdict');
  for(const [c,t] of [...tally].sort((a,b)=>ordre(a[0])-ordre(b[0]))){
    const tri=Object.entries(t.axes).sort((a,b)=>b[1]-a[1]),tot=t.stations-t.sansAxe,top=tri[0];
    const verdict=!tot?'AUCUN AXE PROCHE':top[1]/tot>=0.75&&tot>=2?'SOLIDE':top[1]/tot>=0.75?'UNE SEULE STATION':'PARTAGÉ — à trancher';
    console.log(`${c.padEnd(12)} ${String(t.stations).padStart(4)}      ${tri.map(e=>e[0]+'×'+e[1]).join(' ').padEnd(48)}${t.sansAxe?' (+'+t.sansAxe+' sans axe)':''}  ${verdict}`);
  }
  const fichier=path.join('local-recovery',`axes-equivalences-${new Date().toISOString().slice(0,10)}.csv`);fs.mkdirSync('local-recovery',{recursive:true});
  const cols=['ancien','code','enseigne','nom','adresse','axeLePlusProche','distanceM','autresAxes'],csv=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
  fs.writeFileSync(fichier,'﻿'+[cols.join(';'),...lignes.map(l=>cols.map(c=>csv(l[c])).join(';'))].join('\n'),'utf8');
  console.log(`\nDétail station par station : ${fichier}\nRien n’est modifié.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
