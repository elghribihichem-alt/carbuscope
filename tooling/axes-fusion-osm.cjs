// Usage : node tooling/axes-fusion-osm.cjs "tmp/export routes tunisie.geojson" data/situation/axes-tunisie.geojson
// Fusion des tronçons OSM par axe numéroté. Entrée : export Overpass (GeoJSON). Sortie : un Feature MultiLineString par axe.
const fs=require('fs');
const g=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const norm=r=>r.normalize('NFKC').replace(/[^\x00-\x7F]/g,'').toUpperCase().replace(/[\s.]/g,'');
const CLASSE={A:'Autoroute',RN:'Route nationale',RR:'Route régionale',RL:'Route locale',X:'Voie express (Grand Tunis)',Z:'Voie express (Grand Tunis)'};
const codes=ref=>String(ref||'').split(/[;,\/]|(?<=\d[A-Z]?\d*)\s*-\s*(?=[A-Z])/).map(norm).filter(Boolean)
  .map(c=>c.replace(/^([A-Z]+)0+(\d)/,'$1$2')).filter(c=>/^(A|RN|RR|RL|X|Z)\d*[A-Z]?\d*$/.test(c));
const ecartes={};
// Douglas-Peucker en degrés (tolérance ~10 m)
function dp(pts,tol){if(pts.length<3)return pts;let dmax=0,idx=0;const [a,b]=[pts[0],pts[pts.length-1]];
  for(let i=1;i<pts.length-1;i++){const d=distSeg(pts[i],a,b);if(d>dmax){dmax=d;idx=i}}
  return dmax>tol?[...dp(pts.slice(0,idx+1),tol).slice(0,-1),...dp(pts.slice(idx),tol)]:[a,b]}
function distSeg(p,a,b){const k=Math.cos(p[1]*Math.PI/180),ax=a[0]*k,ay=a[1],bx=b[0]*k,by=b[1],px=p[0]*k,py=p[1];const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;let t=l?((px-ax)*dx+(py-ay)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(ax+t*dx),py-(ay+t*dy))}
const km=l=>{let s=0;for(let i=1;i<l.length;i++){const [x1,y1]=l[i-1],[x2,y2]=l[i],r=Math.PI/180,h=Math.sin((y2-y1)*r/2)**2+Math.cos(y1*r)*Math.cos(y2*r)*Math.sin((x2-x1)*r/2)**2;s+=12742*Math.asin(Math.sqrt(h))}return s};
const axes=new Map();
for(const f of g.features){
  const p=f.properties,cs=codes(p.ref);
  if(!cs.length){const r=String(p.ref||'').trim();ecartes[r]=(ecartes[r]||0)+1;continue}
  const ligne=dp(f.geometry.coordinates,0.0001).map(([x,y])=>[+x.toFixed(5),+y.toFixed(5)]);
  for(const c of cs){
    const a=axes.get(c)??{code:c,lignes:[],noms:{},types:{},osm:[]};
    a.lignes.push(ligne);a.types[p.highway]=(a.types[p.highway]||0)+1;a.osm.push(p['@id']||p.id);
    const nom=p['name:fr']||p.name;if(nom)a.noms[nom]=(a.noms[nom]||0)+1;axes.set(c,a);
  }
}
const ordre=c=>{const m=c.match(/^([A-Z]+)(\d*)/);return ['A','RN','X','Z','RR','RL'].indexOf(m[1])*10000+(+m[2]||0)};
const features=[...axes.values()].sort((a,b)=>ordre(a.code)-ordre(b.code)||a.code.localeCompare(b.code)).map(a=>{
  const famille=a.code.match(/^[A-Z]+/)[0],base=a.code.replace(/E\d*$/,'');
  return {type:'Feature',properties:{code:a.code,famille,classe:CLASSE[famille]??famille,parent:base!==a.code?base:null,
    longueurChausseeKm:Math.round(a.lignes.reduce((t,l)=>t+km(l),0)*10)/10,troncons:a.lignes.length,
    noms:Object.entries(a.noms).sort((x,y)=>y[1]-x[1]).slice(0,5).map(e=>e[0]),
    typesOsm:a.types,source:'OpenStreetMap (ODbL) · export Overpass '+(g.timestamp||'').slice(0,10)},
    geometry:{type:'MultiLineString',coordinates:a.lignes}}});
const sortie={type:'FeatureCollection',source:'© les contributeurs d’OpenStreetMap, licence ODbL',exporte:g.timestamp,features};
fs.writeFileSync(process.argv[3],JSON.stringify(sortie));
const parFam={};for(const f of features){const k=f.properties.famille;parFam[k]=parFam[k]||{axes:0,km:0};parFam[k].axes++;parFam[k].km+=f.properties.longueurChausseeKm}
for(const k in parFam)parFam[k].km=Math.round(parFam[k].km);
console.log(JSON.stringify({axes:features.length,parFamille:parFam,taille_Mo:+(fs.statSync(process.argv[3]).size/1e6).toFixed(1),tronconsSansCode:Object.values(ecartes).reduce((a,b)=>a+b,0)}));
console.log('Écartés (ref sans code exploitable) :',Object.entries(ecartes).map(e=>JSON.stringify(e[0])+'×'+e[1]).join(' '));
console.log(features.filter(f=>['A','RN','X','Z'].includes(f.properties.famille)).map(f=>`${f.properties.code} ${f.properties.longueurChausseeKm} km`).join(' · '));
