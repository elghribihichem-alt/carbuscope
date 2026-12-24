// Rattachement des stations du socle aux axes routiers. Mode PROPOSITION par défaut.
//
//   node tooling/rattacher-axes.cjs              calcule et AFFICHE, écrit un CSV de relecture, ne modifie rien
//   node tooling/rattacher-axes.cjs --appliquer  écrit Station.roadLinks (socle) pour les propositions retenues
//
// Mesure depuis la station vers les axes de RoadAxis (déjà importés) :
//   - ON_AXIS   « Sur l'axe »          : axe à ≤ 60 m ;
//   - ACCESS    « Accès depuis l'axe » : axe à ≤ 200 m ET cité dans l'adresse ou le nom (GP1, P13, MC27…, codes
//                                         anciens ramenés au code actuel) ;
//   - NEARBY    « À proximité »        : autre axe A / RN / RR à ≤ 300 m (au plus 3).
// Exclusions : positions approximatives (POSITION_*) et stations en attente du contrôle terrain des carrefours
// (fichier local-recovery/controle-carrefours-*.xlsx) : elles gardent leurs liens actuels.
// Les liens déjà présents sur une station sont CONSERVÉS ; on n'ajoute que les nouveaux. Les tenants gardent les leurs.
// --retirer-inexistants : retire les liens existants vers un code qui n'existe dans AUCUN axe (ex. « RN130 » lu dans
// « MC N 130 », « A22 ») ; les liens contredits par la géométrie restent, le contrôle terrain des carrefours tranche.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client'),XLSX=require('xlsx');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer'),retirerInexistants=process.argv.includes('--retirer-inexistants');
const canon=code=>{const c=code.normalize('NFKC').replace(/[^\x00-\x7F]/g,'').toUpperCase().replace(/[\s.]/g,'');const m=c.match(/^(GP|P|N|MC|RC|C|A|RN|RR|RL|X|Z)0*(\d*)([A-Z]?\d*)$/);if(!m)return c;return ({GP:'RN',P:'RN',N:'RN',MC:'RR',RC:'RR',C:'RR'}[m[1]]??m[1])+m[2]+m[3]};
const segM=(p,a,b)=>{const k=Math.cos(p[1]*Math.PI/180)*111320,K=110540,ax=a[0]*k,ay=a[1]*K,bx=b[0]*k,by=b[1]*K,px=p[0]*k,py=p[1]*K,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;let t=l?((px-ax)*dx+(py-ay)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
const lignes=seg=>!Array.isArray(seg)||!seg.length?[]:Array.isArray(seg[0])&&typeof seg[0][0]==='number'?[seg]:seg;
const norm=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
const CITES=/\b(GP|MC|P|C|A|RN|RR|RL)\s*\.?\s*(\d{1,3})\b/g;
(async()=>{
  const axes=await db.$queryRaw`SELECT code,famille,segments FROM "RoadAxis"`;
  if(!axes.some(a=>a.famille))throw new Error('Les axes OSM ne sont pas importés (lancer tooling/import-axes-osm.cjs).');
  const index=axes.flatMap(a=>lignes(a.segments).map(l=>{let o=1e9,s=1e9,e=-1e9,n=-1e9;for(const [x,y] of l){o=Math.min(o,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}return {code:a.code,famille:a.famille,l,o,s,e,n}}));
  const proches=(p,r)=>{const m=r/90000,res=new Map();for(const L of index){if(p[0]<L.o-m||p[0]>L.e+m||p[1]<L.s-m||p[1]>L.n+m)continue;for(let i=1;i<L.l.length;i++){const d=segM(p,L.l[i-1],L.l[i]);if(d<=r&&(!res.has(L.code)||d<res.get(L.code).d))res.set(L.code,{code:L.code,famille:L.famille,d})}}return [...res.values()].sort((a,b)=>a.d-b.d)};
  // Stations en attente du contrôle terrain des carrefours
  const attente=new Set();
  const fc=fs.existsSync('local-recovery')?fs.readdirSync('local-recovery').filter(f=>/^controle-carrefours-.*\.xlsx$/.test(f)).sort().pop():null;
  if(fc){const wb=XLSX.readFile(path.join('local-recovery',fc));for(const n of ['Discordances','Carrefours probables'])for(const r of XLSX.utils.sheet_to_json(wb.Sheets[n]??{}))if(r.Code)attente.add(r.Code)}
  const codesConnus=new Set(axes.map(a=>a.code));
  const stations=await db.$queryRaw`SELECT id,code,name,address,lat,lng,"territoryCheck","roadLinks" FROM "Station" WHERE lat IS NOT NULL ORDER BY code`;
  const out=[];const bilan={stations:stations.length,exclues_position:0,en_attente_carrefour:0,sans_axe_a_300m:0,avec_proposition:0,liens:{ON_AXIS:0,ACCESS:0,NEARBY:0},liens_existants_conserves:0};
  for(const s of stations){
    const tous=Array.isArray(s.roadLinks)?s.roadLinks.map(l=>({...l,code:canon(l.code)})):[];
    const inexistants=tous.filter(l=>!codesConnus.has(l.code));bilan.liens_inexistants=(bilan.liens_inexistants??0)+inexistants.length;
    if(inexistants.length)(bilan.exemples_inexistants??=[]).length<10&&bilan.exemples_inexistants.push(`${s.code}:${inexistants.map(l=>l.code).join('+')}`);
    const existants=retirerInexistants?tous.filter(l=>codesConnus.has(l.code)):tous;bilan.liens_existants_conserves+=existants.length;
    const retires=tous.length-existants.length;
    if(String(s.territoryCheck??'').startsWith('POSITION_')){bilan.exclues_position++;if(retires)out.push({s,statut:'PROPOSE',nouveaux:[],pr:[],existants,cites:[]});continue}
    if(attente.has(s.code)){bilan.en_attente_carrefour++;out.push({s,statut:retires?'PROPOSE':'EN_ATTENTE_TERRAIN',nouveaux:[],pr:proches([s.lng,s.lat],300),existants});continue}
    const pr=proches([s.lng,s.lat],300);
    const cites=new Set([...norm(s.address+' '+s.name).replace(/AUTOROUTE\s+/g,'A').matchAll(CITES)].map(m=>canon(m[1]+m[2])));
    const prop=[];
    for(const a of pr){
      if(a.d<=60)prop.push({code:a.code,relation:'ON_AXIS',d:a.d});
      else if(a.d<=200&&cites.has(a.code))prop.push({code:a.code,relation:'ACCESS',d:a.d});
    }
    for(const a of pr)if(!prop.some(x=>x.code===a.code)&&['A','RN','RR'].includes(a.famille)&&prop.filter(x=>x.relation==='NEARBY').length<3)prop.push({code:a.code,relation:'NEARBY',d:a.d});
    const nouveaux=prop.filter(p=>!existants.some(e=>e.code===p.code)).slice(0,Math.max(0,12-existants.length));
    if(!pr.length)bilan.sans_axe_a_300m++;
    if(nouveaux.length)bilan.avec_proposition++;
    for(const n of nouveaux)bilan.liens[n.relation]++;
    out.push({s,statut:nouveaux.length||retires?'PROPOSE':pr.length?'DEJA_COMPLET':'SANS_AXE',nouveaux,pr,existants,cites:[...cites]});
  }
  console.log(JSON.stringify({...bilan,fichier_carrefours:fc??'aucun'},null,1));
  console.log('\nÉchantillon :');for(const o of out.filter(x=>x.statut==='PROPOSE').slice(0,12))console.log(`${o.s.code.padEnd(18)} ${o.s.name.slice(0,26).padEnd(26)} ${o.nouveaux.map(n=>`${n.code} ${n.relation==='ON_AXIS'?'sur':n.relation==='ACCESS'?'accès':'proche'} ${Math.round(n.d)} m`).join(' · ')}`);
  fs.mkdirSync('local-recovery',{recursive:true});const f=path.join('local-recovery',`rattachement-axes-${new Date().toISOString().slice(0,10)}.csv`);
  const csv=v=>{const t=String(v??'');return /[";\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t};
  fs.writeFileSync(f,'﻿'+['code;station;adresse;statut;liens_proposes;axes_a_300m;codes_cites;liens_existants',...out.map(o=>[o.s.code,o.s.name,o.s.address,o.statut,o.nouveaux.map(n=>`${n.code}:${n.relation}:${Math.round(n.d)}m`).join(' '),o.pr.map(a=>`${a.code} ${Math.round(a.d)}m`).join(' '),(o.cites??[]).join(' '),o.existants.map(e=>`${e.code}:${e.relation}`).join(' ')].map(csv).join(';'))].join('\n'),'utf8');
  console.log(`\nRelecture complète : ${f}`);
  if(!appliquer){console.log('Rien n’est écrit. Relancez avec --appliquer après relecture.');return}
  let n=0;
  for(const o of out.filter(x=>x.statut==='PROPOSE')){const liens=[...o.existants.map(({code,relation})=>({code,relation})),...o.nouveaux.map(({code,relation})=>({code,relation}))];
    await db.$executeRaw`UPDATE "Station" SET "roadLinks"=${JSON.stringify(liens)}::jsonb WHERE id=${o.s.id}`;n++}
  console.log(`${n} station(s) rattachée(s). Liens existants conservés ; positions approximatives et carrefours en attente non touchés.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
