// Fichier de contrôle terrain : stations de carrefour. LECTURE SEULE sur la base ; écrit un Excel à compléter.
//
//   node tooling/controle-carrefours.cjs        → local-recovery/controle-carrefours-AAAA-MM-JJ.xlsx
//
// Feuille « Discordances » (prioritaire) : l'adresse livrée cite un axe (GP11, MC27…) mais la station est plus
//   près d'un autre axe, ou d'aucun : carrefour, rond-point ou position à reprendre.
// Feuille « Carrefours probables » : au moins deux axes numérotés (A, RN, RR) à moins de 60 m.
// Colonnes en jaune à compléter : axe principal, autres axes du carrefour, sens, GPS corrigé, remarque.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client'),XLSX=require('xlsx');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const axes=JSON.parse(fs.readFileSync('data/situation/axes-tunisie.geojson','utf8')).features;
const canon=code=>{const c=code.normalize('NFKC').replace(/[^\x00-\x7F]/g,'').toUpperCase().replace(/[\s.]/g,'');const m=c.match(/^(GP|P|N|MC|RC|C|A|RN|RR|RL|X|Z)0*(\d*)([A-Z]?\d*)$/);if(!m)return c;return ({GP:'RN',P:'RN',N:'RN',MC:'RR',RC:'RR',C:'RR'}[m[1]]??m[1])+m[2]+m[3]};
const segM=(p,a,b)=>{const k=Math.cos(p[1]*Math.PI/180)*111320,K=110540,ax=a[0]*k,ay=a[1]*K,bx=b[0]*k,by=b[1]*K,px=p[0]*k,py=p[1]*K,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;let t=l?((px-ax)*dx+(py-ay)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
const index=axes.flatMap(f=>f.geometry.coordinates.map(l=>{let o=1e9,s=1e9,e=-1e9,n=-1e9;for(const [x,y] of l){o=Math.min(o,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}return {code:f.properties.code,l,o,s,e,n}}));
function proches(lng,lat,r){const m=r/90000,res=new Map();for(const L of index){if(lng<L.o-m||lng>L.e+m||lat<L.s-m||lat>L.n+m)continue;for(let i=1;i<L.l.length;i++){const d=segM([lng,lat],L.l[i-1],L.l[i]);if(d<=r&&(!res.has(L.code)||d<res.get(L.code)))res.set(L.code,d)}}return [...res].sort((a,b)=>a[1]-b[1])}
const norm=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
const CITES=/\b(GP|MC|P|C|A|RN|RR|RL)\s*\.?\s*(\d{1,3})\b/g;
const fmt=l=>l.map(([c,d])=>`${c} (${Math.round(d)} m)`).join(' · ');
(async()=>{
  const stations=await db.$queryRaw`SELECT s.code,s.name,s.address,s.gouvernorat,s.delegation,s.lat,s.lng,s."territoryCheck",coalesce(b.name,'?') AS enseigne FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId" WHERE s.lat IS NOT NULL ORDER BY s.gouvernorat,s.code`;
  const fiables=stations.filter(s=>!String(s.territoryCheck??'').startsWith('POSITION_'));
  const disc=[],carr=[];
  for(const s of fiables){
    const pr=proches(s.lng,s.lat,300),majeurs=pr.filter(([c,d])=>/^(A|RN|RR)\d/.test(c)&&d<=60);
    const texte=norm(s.address+' '+s.name).replace(/AUTOROUTE\s+/g,'A');
    const cites=[...new Set([...texte.matchAll(CITES)].map(m=>canon(m[1]+m[2])))].filter(c=>c!=='A22');
    const absents=cites.filter(c=>!pr.some(([x])=>x===c));
    const base={Code:s.code,Enseigne:s.enseigne,Station:s.name,'Adresse livrée':s.address||'',Gouvernorat:s.gouvernorat,'Délégation':s.delegation||'',Latitude:s.lat,Longitude:s.lng,'Google Maps':`https://www.google.com/maps?q=${s.lat},${s.lng}`};
    const vide={'➤ Axe principal':'','➤ Autres axes du carrefour':'','➤ Sens (vers…)':'','➤ Latitude corrigée':'','➤ Longitude corrigée':'','➤ Remarque':''};
    if(absents.length)disc.push({...base,'Axe cité (code actuel)':absents.join(', '),'Axes à moins de 300 m':fmt(pr.slice(0,4))||'aucun',
      Question:pr.length?`L’adresse cite ${absents.join(', ')} mais la station est près de ${pr[0][0]} : carrefour, rond-point, ou position à reprendre ?`:`L’adresse cite ${absents.join(', ')} mais aucun axe numéroté à 300 m : position à reprendre ?`,...vide});
    else if(new Set(majeurs.map(m=>m[0])).size>=2)carr.push({...base,'Axes à moins de 60 m':fmt(majeurs),Question:'Station de carrefour : quel est l’axe principal, et les autres axes sont-ils accessibles ?',...vide});
  }
  const feuille=rows=>{const ws=XLSX.utils.json_to_sheet(rows);if(!rows.length)return ws;const cols=Object.keys(rows[0]);
    ws['!cols']=cols.map(c=>({wch:c==='Question'?70:c.startsWith('➤')?22:c==='Google Maps'?14:c==='Station'||c.startsWith('Adresse')?30:c.startsWith('Axe')?34:12}));
    const iMaps=cols.indexOf('Google Maps');rows.forEach((r,i)=>{const ref=XLSX.utils.encode_cell({r:i+1,c:iMaps});ws[ref]={t:'s',v:'Ouvrir',l:{Target:r['Google Maps']}}});
    ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:rows.length,c:cols.length-1}})};return ws};
  const notice=XLSX.utils.aoa_to_sheet([['Contrôle terrain des stations de carrefour — BLACK BARIL'],['Généré le',new Date().toLocaleString('fr-FR')],[],
    ['À compléter','Uniquement les colonnes marquées ➤. Ne pas modifier les autres : elles servent à relire le fichier.'],
    ['Axe principal','Code actuel : A1, RN3, RR35, RL451… (GP, P, MC, C acceptés, ramenés au code actuel).'],
    ['Autres axes','Codes séparés par des virgules, pour les stations de rond-point ou de carrefour.'],
    ['Sens','« vers Tunis », « vers Hammamet »… Vide si la station est accessible dans les deux sens.'],
    ['GPS corrigé','Seulement si la position est fausse. La position livrée est conservée dans l’historique.'],
    [],['Axes','© les contributeurs d’OpenStreetMap (ODbL), export du 13/12/2026, en attendant le référentiel nettoyé.']]);
  notice['!cols']=[{wch:18},{wch:100}];
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,notice,'Notice');XLSX.utils.book_append_sheet(wb,feuille(disc),'Discordances');XLSX.utils.book_append_sheet(wb,feuille(carr),'Carrefours probables');
  fs.mkdirSync('local-recovery',{recursive:true});const fichier=path.join('local-recovery',`controle-carrefours-${new Date().toISOString().slice(0,10)}.xlsx`);
  XLSX.writeFile(wb,fichier);
  console.log(JSON.stringify({stations_position_fiable:fiables.length,discordances:disc.length,carrefours_probables:carr.length},null,1));
  console.log(`Fichier à compléter : ${fichier}\nRien n’est modifié dans la base.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
