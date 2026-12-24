// Fiche de situation de chaque station : MESURES depuis la station, puis classement avec confiance. LECTURE SEULE.
//
//   node tooling/situation-stations.cjs                         seuils par défaut
//   node tooling/situation-stations.cjs --ville=1500 --bourg=800 --village=300
//
// Mesures (toutes prises depuis la station) :
//   - localités OSM les plus proches (ville / petite ville / village) et distance au point de la localité ;
//   - axes numérotés les plus proches (data/situation/axes-tunisie.geojson) ;
//   - contour bâti OSM qui contient la station (résidentiel ou zone d'activités), sa surface, la distance au bord ;
//   - densité de la délégation (population 2024 / surface officielle).
// Règles :
//   - AGGLOMERATION si une localité est à moins du seuil de son rang (règle principale : les points de localité
//     sont fiables, les contours ne le sont pas toujours : lotissements projetés vides, zones trop larges) ;
//   - un contour résidentiel ne CONFIRME que s'il est « corroboré » : une localité à moins de 1 km de lui,
//     surface raisonnable (< 8 km²) ; sinon il est noté « non confirmé » et ne compte pas ;
//   - ZONE_ACTIVITES si la station est dans une zone industrielle ou commerciale de taille raisonnable ;
//   - AGGLOMERATION aussi si la délégation est DENSE (≥ 1 500 hab/km² par défaut, --dense=) : tissu urbain continu
//     du Grand Tunis, de Sousse, de Sfax (Ettadhamen, Douar Hicher…) où les quartiers ne sont pas des localités OSM ;
//   - LIAISON sinon ; l'axe le plus proche est toujours mesuré à part.
//   - Confiance FORTE / MOYENNE / FAIBLE ; les FAIBLE partent dans un Excel de contrôle terrain.
// Les stations à position approximative (POSITION_*) ne sont pas classées : la mesure serait fausse.
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client'),XLSX=require('xlsx');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const arg=(k,d)=>{const a=process.argv.find(x=>x.startsWith(`--${k}=`));return a?Number(a.split('=')[1]):d};
const SEUIL={city:arg('ville',1500),town:arg('bourg',800),village:arg('village',300)};
const RANG={city:'ville',town:'petite ville',village:'village'};
const SURFACE_MAX_KM2=8,CORROBORATION_M=1000,DENSE=arg('dense',1500);
const emp=JSON.parse(fs.readFileSync('data/situation/emprises-tunisie.geojson','utf8')).features;
const axes=JSON.parse(fs.readFileSync('data/situation/axes-tunisie.geojson','utf8')).features;
// --- géométrie (mètres, projection locale) ---
const K=110540,kx=lat=>Math.cos(lat*Math.PI/180)*111320;
const dist=(a,b)=>{const k=kx((a[1]+b[1])/2);return Math.hypot((a[0]-b[0])*k,(a[1]-b[1])*K)};
const segM=(p,a,b)=>{const k=kx(p[1]),ax=a[0]*k,ay=a[1]*K,bx=b[0]*k,by=b[1]*K,px=p[0]*k,py=p[1]*K,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;let t=l?((px-ax)*dx+(py-ay)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
const dansAnneau=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>p[1])!==(yj>p[1])&&p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi)c=!c}return c};
const polys=f=>f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
const dansPoly=(p,f)=>polys(f).some(pl=>dansAnneau(p,pl[0])&&!pl.slice(1).some(h=>dansAnneau(p,h)));
const auBord=(p,f)=>{let m=Infinity;for(const pl of polys(f))for(const r of pl)for(let i=1;i<r.length;i++)m=Math.min(m,segM(p,r[i-1],r[i]));return m};
const aire=f=>{let s=0;for(const pl of polys(f)){const r=pl[0],k=kx(r[0][1]);let a=0;for(let i=0,j=r.length-1;i<r.length;j=i++)a+=(r[j][0]*k)*(r[i][1]*K)-(r[i][0]*k)*(r[j][1]*K);s+=Math.abs(a)/2}return s/1e6};
const bbox=f=>{let o=1e9,s=1e9,e=-1e9,n=-1e9;for(const pl of polys(f))for(const [x,y] of pl[0]){o=Math.min(o,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}return {o,s,e,n}};
const contours=emp.filter(f=>f.properties.type!=='LOCALITE').map(f=>({f,b:bbox(f),km2:aire(f)}));
const localites=emp.filter(f=>f.properties.type==='LOCALITE'&&SEUIL[f.properties.place]);
const axeIndex=axes.flatMap(f=>f.geometry.coordinates.map(l=>{let o=1e9,s=1e9,e=-1e9,n=-1e9;for(const [x,y] of l){o=Math.min(o,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}return {code:f.properties.code,l,o,s,e,n}}));
const pres=(b,p,m)=>{const d=m/90000;return p[0]>=b.o-d&&p[0]<=b.e+d&&p[1]>=b.s-d&&p[1]<=b.n+d};
// corroboration d'un contour : une localité à moins de 1 km de lui (calculée à la demande, mise en cache)
const cacheCorro=new Map();
function corrobore(c){if(cacheCorro.has(c))return cacheCorro.get(c);let r=null;
  for(const l of localites){const p=l.geometry.coordinates;if(!pres(c.b,p,CORROBORATION_M))continue;const d=dansPoly(p,c.f)?0:auBord(p,c.f);if(d<=CORROBORATION_M&&(!r||d<r.d))r={nom:l.properties.nom,place:l.properties.place,d}}
  cacheCorro.set(c,r);return r}
const m0=v=>v==null?'':Math.round(v);
(async()=>{
  const stations=await db.$queryRaw`SELECT s.id,s.code,s.name,s.address,s.gouvernorat,s.delegation,s."delegationCode",s.lat,s.lng,s."territoryCheck",coalesce(b.name,'?') AS enseigne FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId" WHERE s.lat IS NOT NULL ORDER BY s.code`;
  const dens=await db.$queryRaw`SELECT a.code,a.name,NULLIF(regexp_replace(coalesce(a.properties->>'population_2024',''),'[^0-9]','','g'),'')::int AS pop,ST_Area(a.geometry::geography)/1e6 AS km2
    FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active WHERE a.level='delegation'`;
  const densite=new Map(dens.map(r=>[r.code,r.pop&&r.km2?r.pop/r.km2:null]));
  const res=[];
  for(const s of stations){
    const p=[s.lng,s.lat];
    if(String(s.territoryCheck??'').startsWith('POSITION_')){res.push({s,milieu:'NON_CLASSEE',confiance:'',raison:'Position approximative : mesure impossible'});continue}
    const locs=localites.map(l=>({nom:l.properties.nom,place:l.properties.place,d:dist(p,l.geometry.coordinates)})).sort((a,b)=>a.d-b.d).slice(0,3);
    const ax=[];const m=600/90000;for(const L of axeIndex){if(p[0]<L.o-m||p[0]>L.e+m||p[1]<L.s-m||p[1]>L.n+m)continue;let best=Infinity;for(let i=1;i<L.l.length;i++)best=Math.min(best,segM(p,L.l[i-1],L.l[i]));if(best<=600){const a=ax.find(x=>x.code===L.code);if(!a)ax.push({code:L.code,d:best});else a.d=Math.min(a.d,best)}}
    ax.sort((a,b)=>a.d-b.d);
    const dedans=contours.filter(c=>pres(c.b,p,0)&&dansPoly(p,c.f)).map(c=>({c,type:c.f.properties.type,km2:c.km2,bord:auBord(p,c.f)}));
    const resid=dedans.filter(x=>x.type==='AGGLOMERATION').sort((a,b)=>a.km2-b.km2)[0]??null;
    const za=dedans.filter(x=>x.type==='ZONE_ACTIVITES').sort((a,b)=>a.km2-b.km2)[0]??null;
    const corro=resid&&resid.km2<SURFACE_MAX_KM2?corrobore(resid.c):null;
    const etatContour=!resid?'aucun':resid.km2>=SURFACE_MAX_KM2?'trop large':corro?'confirmé':'non confirmé';
    const proche=locs.find(l=>l.d<=SEUIL[l.place]);const dens1=densite.get(s.delegationCode)??null;
    let milieu,confiance,raison;
    if(proche){milieu='AGGLOMERATION';raison=`${proche.nom} (${RANG[proche.place]}) à ${m0(proche.d)} m, seuil ${SEUIL[proche.place]} m`;
      confiance=proche.d>0.8*SEUIL[proche.place]?((dens1??0)>=DENSE?'MOYENNE':'FAIBLE'):etatContour==='confirmé'||(dens1??0)>=DENSE?'FORTE':'MOYENNE'}
    else if((dens1??0)>=DENSE){milieu='AGGLOMERATION';raison=`délégation dense : ${m0(dens1)} hab/km²${locs[0]?` · ${locs[0].nom} à ${m0(locs[0].d)} m`:''}`;confiance=resid?'FORTE':'MOYENNE'}
    else if(za&&za.km2<SURFACE_MAX_KM2){milieu='ZONE_ACTIVITES';raison=`dans ${za.c.f.properties.nom||'une zone '+za.c.f.properties.landuse} (${za.km2.toFixed(2)} km²)`;confiance=za.km2<3?'MOYENNE':'FAIBLE'}
    else if(etatContour==='confirmé'){milieu='AGGLOMERATION';raison=`contour résidentiel confirmé par ${corro.nom}, mais localité au-delà du seuil`;confiance=(dens1??0)>=300?'MOYENNE':'FAIBLE'}
    else{milieu='LIAISON';const l0=locs[0];raison=`${l0?`${l0.nom} (${RANG[l0.place]}) à ${m0(l0.d)} m`:'aucune localité'}${ax[0]?` · ${ax[0].code} à ${m0(ax[0].d)} m`:' · aucun axe numéroté à 600 m'}`;
      confiance=l0&&l0.d<1.25*SEUIL[l0.place]?'FAIBLE':ax[0]&&ax[0].d<=100?'FORTE':'MOYENNE'}
    res.push({s,milieu,confiance,raison,locs,ax,etatContour,resid,za,dens1});
  }
  const bilan={};for(const r of res){const k=r.milieu+(r.confiance?' · '+r.confiance:'');bilan[k]=(bilan[k]||0)+1}
  console.log(JSON.stringify({seuils_m:SEUIL,densite_urbaine:DENSE,stations:res.length,bilan},null,1));
  const contoursBilan={};for(const r of res)if(r.etatContour)contoursBilan[r.etatContour]=(contoursBilan[r.etatContour]||0)+1;console.log('Contours résidentiels contenant la station :',JSON.stringify(contoursBilan));
  console.log('\nÉchantillon (5 par milieu) :');
  for(const mil of ['AGGLOMERATION','ZONE_ACTIVITES','LIAISON'])for(const r of res.filter(x=>x.milieu===mil).slice(0,5))console.log(`${mil.padEnd(15)} ${r.confiance.padEnd(8)} ${r.s.code.padEnd(18)} ${r.s.name.slice(0,26).padEnd(26)} ${r.raison}`);
  // Sorties : CSV complet + Excel des confiances faibles
  const lignes=res.map(r=>({Code:r.s.code,Enseigne:r.s.enseigne,Station:r.s.name,'Adresse livrée':r.s.address||'',Gouvernorat:r.s.gouvernorat,'Délégation':r.s.delegation||'',Latitude:r.s.lat,Longitude:r.s.lng,
    Milieu:r.milieu,Confiance:r.confiance,Raison:r.raison,
    'Localité 1':r.locs?.[0]?`${r.locs[0].nom} (${RANG[r.locs[0].place]}) ${m0(r.locs[0].d)} m`:'','Localité 2':r.locs?.[1]?`${r.locs[1].nom} (${RANG[r.locs[1].place]}) ${m0(r.locs[1].d)} m`:'',
    'Axes à 600 m':(r.ax??[]).slice(0,3).map(a=>`${a.code} ${m0(a.d)} m`).join(' · '),
    'Contour résidentiel':r.etatContour??'', 'Surface contour km²':r.resid?+r.resid.km2.toFixed(2):'','Bord du contour m':r.resid?m0(r.resid.bord):'',
    'Zone d’activités':r.za?`${r.za.c.f.properties.nom||r.za.c.f.properties.landuse} (${r.za.km2.toFixed(2)} km²)`:'',
    'Densité délégation hab/km²':r.dens1!=null?Math.round(r.dens1):''}));
  fs.mkdirSync('local-recovery',{recursive:true});const jour=new Date().toISOString().slice(0,10);
  const csv=v=>{const t=String(v??'');return /[";\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t};const cols=Object.keys(lignes[0]);
  fs.writeFileSync(path.join('local-recovery',`situation-stations-${jour}.csv`),'﻿'+[cols.join(';'),...lignes.map(l=>cols.map(c=>csv(l[c])).join(';'))].join('\n'),'utf8');
  const faibles=lignes.filter(l=>l.Confiance==='FAIBLE').map(l=>({...l,'Google Maps':`https://www.google.com/maps?q=${l.Latitude},${l.Longitude}`,'➤ Milieu constaté':'','➤ Remarque':''}));
  const wb=XLSX.utils.book_new();
  const notice=XLSX.utils.aoa_to_sheet([['Contrôle terrain : milieu des stations à confiance faible'],['Seuils',`ville ${SEUIL.city} m · petite ville ${SEUIL.town} m · village ${SEUIL.village} m · délégation dense ≥ ${DENSE} hab/km²`],['➤ Milieu constaté','AGGLOMERATION | ZONE_ACTIVITES | LIAISON'],['Source','Localités et contours : © contributeurs OpenStreetMap (ODbL). Contour « non confirmé » ou « trop large » : non retenu.']]);notice['!cols']=[{wch:20},{wch:110}];
  const ws=XLSX.utils.json_to_sheet(faibles);if(faibles.length){const c=Object.keys(faibles[0]),i=c.indexOf('Google Maps');faibles.forEach((r,k)=>{ws[XLSX.utils.encode_cell({r:k+1,c:i})]={t:'s',v:'Ouvrir',l:{Target:r['Google Maps']}}});ws['!cols']=c.map(x=>({wch:x==='Raison'?60:x.startsWith('Local')||x.startsWith('Axes')?30:14}));ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:faibles.length,c:c.length-1}})}}
  XLSX.utils.book_append_sheet(wb,notice,'Notice');XLSX.utils.book_append_sheet(wb,ws,'Confiance faible');
  const fx=path.join('local-recovery',`controle-milieu-${jour}.xlsx`);XLSX.writeFile(wb,fx);
  console.log(`\nDétail complet : local-recovery/situation-stations-${jour}.csv\nContrôle terrain (${faibles.length} stations) : ${fx}\nRien n’est modifié dans la base.`);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
