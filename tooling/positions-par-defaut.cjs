// Positions par défaut et délégation retrouvée par le nom. Les COORDONNÉES LIVRÉES NE SONT JAMAIS MODIFIÉES.
//
//   node tooling/positions-par-defaut.cjs              AFFICHE les propositions, n'écrit rien
//   node tooling/positions-par-defaut.cjs --appliquer  écrit territoryCheck (+ codes quand la délégation est retrouvée)
//
// Détection : stations à moins de 10 m d'une autre station (toutes enseignes). Deux stations réelles ne
// sont jamais à 10 m l'une de l'autre : au moins une position est recopiée ou géocodée au chef-lieu.
//   - POSITION_PAR_DEFAUT  : point partagé à l'identique par au moins 2 stations (géolocalisation par défaut)
//   - POSITION_A_VERIFIER  : à moins de 10 m d'une autre station sans être identique
// Délégation : le nom de la station (« KORBA », « JEM », « SIDI AMOR BOUHAJLA ») est comparé aux délégations
// du référentiel, en préférant le gouvernorat actuel. Une seule correspondance au meilleur rang = retenue ;
// aucune ou plusieurs = délégation « à établir » (code vidé, la station sort des comptes par délégation).
// Ces stations sont écartées des calculs de distance par l'application ; elles restent dans les effectifs.
// Une station CONFIRMEE_TERRAIN (tooling/confirmer-position.cjs) n'est jamais re-signalée.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer'),SEUIL_M=10;
const norm=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
// Cœur du nom : sans enseigne, sans numéro, et SANS les axes (« Rte de Msaken », « Route Mahdia ») qui
// désignent la destination d'une route, pas la délégation où se trouve la station.
const coeur=nom=>norm(nom).replace(/^(ola energy|totalenergies|station|ss)\s+/,'')
  .replace(/\b(rte|route|av|avenue|bd|boulevard|entree|sortie|direction)\s+((de|du|d|des|la|el)\s+)?[a-z]+/g,' ')
  .replace(/\b(ii|iii|iv|gpl|gp\s?\d+|pk\s?\d+|\d+)\b/g,' ').replace(/\s+/g,' ').trim();
const sansArticle=v=>v.replace(/^(al|el|la|le|l)\s+/,'');
const compact=v=>v.replace(/\b(el|la|le|les|ben|bou)\b/g,m=>m).replace(/ /g,'');
const squelette=v=>compact(v).replace(/[aeiouy]/g,'').replace(/(.)\1+/g,'$1');
const m=(a,b)=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r,h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))};
const p_note=l=>/^(hors|ressemblance)/.test(l.candidats)?'  ('+l.candidats+')':'';
const csv=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
(async()=>{
  const stations=await db.$queryRaw`SELECT s.id,s.code,s.name,s.gouvernorat,s.delegation,s.lat,s.lng,s."governorateCode",s."delegationCode",s."territoryCheck",coalesce(b.name,'?') AS enseigne FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId" WHERE s.lat IS NOT NULL AND s.lng IS NOT NULL`;
  const dels=await db.$queryRaw`SELECT a.code,a.name,a."parentCode",g.name AS gouv FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active LEFT JOIN "AdministrativeArea" g ON g."datasetId"=a."datasetId" AND g.code=a."parentCode" WHERE a.level='delegation'`;
  const D=dels.map(d=>({...d,n:norm(d.name)})).map(d=>({...d,a:sansArticle(d.n),c:compact(d.n),k:squelette(sansArticle(d.n))}));
  const nomDel=new Map(dels.map(d=>[d.code,d.name+' ('+d.gouv+')']));
  // 1. Détection
  const drapeau=new Map();
  for(let i=0;i<stations.length;i++)for(let j=i+1;j<stations.length;j++){
    const a=stations[i],b=stations[j];if(Math.abs(a.lat-b.lat)>0.001||Math.abs(a.lng-b.lng)>0.001)continue;
    const d=m(a,b);if(d>SEUIL_M)continue;
    const t=(a.lat===b.lat&&a.lng===b.lng)?'POSITION_PAR_DEFAUT':'POSITION_A_VERIFIER';
    for(const s of [a,b])if(s.territoryCheck!=='CONFIRMEE_TERRAIN'&&drapeau.get(s.id)!=='POSITION_PAR_DEFAUT')drapeau.set(s.id,t);
  }
  // 2. Délégation par le nom
  const proposer=s=>{
    const c=coeur(s.name);if(c.length<3)return {rang:null,candidats:[]};
    const ca=sansArticle(c),cc=compact(c),ck=squelette(ca);
    const rangs=[d=>d.n===c||d.a===ca,d=>d.k===ck&&ck.length>=3,d=>d.c.length>=5&&(cc.includes(d.c)||d.c.startsWith(cc)&&cc.length>=5)];
    for(let r=0;r<rangs.length;r++){
      let cands=D.filter(rangs[r]);
      const meme=cands.filter(d=>d.parentCode===s.governorateCode);
      if(meme.length)return {rang:r+1,candidats:meme};
      // Changement de gouvernorat : seulement sur le nom exact (« SKHIRA » → Skhira, Sfax). Une ressemblance
      // approchée hors du gouvernorat (« EL KARMA » ≈ Le Kram) n'est jamais retenue, seulement signalée.
      if(cands.length)return r===0?{rang:1,candidats:cands}:{rang:null,candidats:[],note:'hors gouvernorat écarté : '+cands.map(d=>d.name+' ('+d.gouv+')').join(' / ')};
    }
    return {rang:null,candidats:[]};
  };
  const lignes=[];
  for(const s of stations){
    const check=drapeau.get(s.id);if(!check)continue;
    let p=proposer(s);
    // Ghraba (localité d'El Hencha) ≠ El Ghraïba (délégation) : le squelette de consonnes ne suffit pas à
    // contredire une position qui n'est qu'« à vérifier ». Il ne sert que pour les positions par défaut.
    if(check==='POSITION_A_VERIFIER'&&p.rang===2)p={rang:null,candidats:[],note:'ressemblance écartée : '+p.candidats.map(d=>d.name+' ('+d.gouv+')').join(' / ')};
    const unique=p.candidats.length===1?p.candidats[0]:null;
    let delegationCode=s.delegationCode,governorateCode=s.governorateCode,decision;
    if(unique){delegationCode=unique.code;governorateCode=unique.parentCode;decision=unique.code===s.delegationCode?'CONFIRMEE_PAR_LE_NOM':'RETROUVEE_PAR_LE_NOM'}
    else if(check==='POSITION_PAR_DEFAUT'){delegationCode=null;governorateCode=s.governorateCode;decision=p.candidats.length>1?'AMBIGUE_A_ETABLIR':'A_ETABLIR'}
    else decision='GARDEE_PAR_LA_POSITION';
    lignes.push({...s,check,decision,rang:p.rang??'',avant:nomDel.get(s.delegationCode)??'-',apres:delegationCode?nomDel.get(delegationCode):'à établir',
      candidats:p.note??p.candidats.map(d=>d.name+' ('+d.gouv+')').join(' / '),newDel:delegationCode,newGov:governorateCode,autreGouv:governorateCode!==s.governorateCode?'oui':''});
  }
  lignes.sort((a,b)=>a.check.localeCompare(b.check)||a.enseigne.localeCompare(b.enseigne)||a.code.localeCompare(b.code));
  const compte=k=>lignes.filter(l=>l.decision===k).length;
  console.log(JSON.stringify({stations_signalees:lignes.length,position_par_defaut:lignes.filter(l=>l.check==='POSITION_PAR_DEFAUT').length,position_a_verifier:lignes.filter(l=>l.check==='POSITION_A_VERIFIER').length,
    delegation_retrouvee_par_le_nom:compte('RETROUVEE_PAR_LE_NOM'),delegation_confirmee_par_le_nom:compte('CONFIRMEE_PAR_LE_NOM'),a_etablir:compte('A_ETABLIR')+compte('AMBIGUE_A_ETABLIR'),gardee_par_la_position:compte('GARDEE_PAR_LA_POSITION'),changement_de_gouvernorat:lignes.filter(l=>l.autreGouv).length},null,1));
  for(const l of lignes)console.log(`${l.check==='POSITION_PAR_DEFAUT'?'DEFAUT ':'VERIF  '} ${l.code.padEnd(18)} ${l.name.slice(0,34).padEnd(34)} ${l.decision.padEnd(22)} ${l.avant}  →  ${l.apres}${l.autreGouv?'  [AUTRE GOUVERNORAT]':''}${l.decision.startsWith('AMBIGUE')?'  candidats : '+l.candidats:''}${p_note(l)}`);
  const dossier='local-recovery';fs.mkdirSync(dossier,{recursive:true});
  const fichier=path.join(dossier,`positions-par-defaut-${new Date().toISOString().slice(0,10)}.csv`);
  const cols=['check','decision','rang','code','enseigne','name','gouvernorat','delegation','lat','lng','avant','apres','autreGouv','candidats'];
  fs.writeFileSync(fichier,'﻿'+[cols.join(';'),...lignes.map(l=>cols.map(c=>csv(l[c])).join(';'))].join('\n'),'utf8');
  console.log(`\nRapport : ${fichier}`);
  if(!appliquer){console.log('Rien n’est écrit. Relancez avec --appliquer après relecture.');return}
  let n=0;for(const l of lignes){await db.$executeRaw`UPDATE "Station" SET "territoryCheck"=${l.check},"delegationCode"=${l.newDel},"governorateCode"=${l.newGov} WHERE id=${l.id}`;n++}
  console.log(`${n} station(s) signalée(s). Coordonnées et noms livrés inchangés.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
