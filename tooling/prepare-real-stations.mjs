import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

export function parseCsv(text){
 const rows=[];let row=[],cell='',quoted=false
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===','&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell=''}else cell+=c}
 if(quoted)throw Error('CSV incomplet : guillemets non fermés')
 if(cell||row.length){row.push(cell);rows.push(row)}
 const headers=rows.shift().map(s=>s.replace(/^\uFEFF/,'').trim())
 return rows.map((r,i)=>{if(r.length!==headers.length)throw Error(`CSV ligne ${i+2}: nombre de colonnes inattendu`);return Object.fromEntries([['sourceRow',i+2],...headers.map((h,j)=>[h,r[j].trim()])])})
}
export function distance(a,b){const rad=Math.PI/180,dlat=(a.lat-b.lat)*rad,dlng=(a.lng-b.lng)*rad;return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2)))}
const out='local-recovery/real-stations-2026-10-23'
fs.mkdirSync(out,{recursive:true})
const files=['agilstations2025.csv','shell.txt'];const archive='local-recovery/deliveries/2026-10-23-government-stations'
fs.mkdirSync(archive,{recursive:true})
const manifest=files.map(file=>{const bytes=fs.readFileSync(path.join('C:/Users/HP/Desktop',file)),destination=path.join(archive,file);if(fs.existsSync(destination)&&!fs.readFileSync(destination).equals(bytes))throw Error('Archive différente : '+file);fs.writeFileSync(destination,bytes);return {file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),deliveryDate:'2026-10-23',declaredSourceDate:'2025-03-11',sourceDeclaredByUser:'catalog.data.gov.tn',sourceIndependentlyVerified:false}})
fs.writeFileSync(path.join(archive,'manifest.json'),JSON.stringify(manifest,null,2))
const govNames=['Ariana','Béja','Ben Arous','Bizerte','Gabès','Gafsa','Jendouba','Kairouan','Kasserine','Kébili','Le Kef','Mahdia','Manouba','Médenine','Monastir','Nabeul','Sfax','Sidi Bouzid','Siliana','Sousse','Tataouine','Tozeur','Tunis','Zaghouan']
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/^la /,'').replace(/^kef$/,'le kef').trim()
const gov=s=>govNames.find(n=>norm(n)===norm(s))??''
const unknown=['status','traffic','open24','open7j','services','rating','lastVerified']
const base=(brand,key,name,lat,lng,source)=>({id:'real-'+key,code:'BB-'+key.toUpperCase(),brand,name,lat:Number(lat),lng:Number(lng),gouvernorat:'',delegation:'',address:'',services:[],open24:false,source:{...source,deliveryDate:'2026-10-23',fieldVerified:false,unknownFields:[...unknown],raw:source.raw??null}})
const agil=parseCsv(fs.readFileSync(path.join(archive,files[0]),'utf8')).map(r=>{
 const s=base('agil','GOV-AGIL-'+r._id,r['S/S'],r.Lat,r.Lon,{file:files[0],row:r.sourceRow,recordId:r._id,declaredSourceDate:'2025-03-11',provider:'Portail gouvernemental — source déclarée'})
 s.gouvernorat=gov(r['Gouv.']);s.address=r.Adresse;s.source.locality=r.Localite;s.source.raw=r
 for(const [column,slug] of Object.entries({Shop:'boutique',Cafeteria:'cafe',Lavage:'lavage',Restaurant:'restaurant',Vidange:'vidange',pneumatique:'pneumatique',diagnostique:'diagnostic'}))if(r[column]?.toLowerCase()==='oui')s.services.push(slug)
 if(r['24h/24']?.toLowerCase()==='oui'){s.open24=true;s.source.unknownFields=s.source.unknownFields.filter(f=>f!=='open24')}
 return s
})
const shell=parseCsv(fs.readFileSync(path.join(archive,files[1]),'utf8')).map(r=>{const s=base('shell','GOV-SHELL-'+r.id,r.station,r.latitude,r.longitude,{file:files[1],row:r.sourceRow,recordId:r.id,declaredSourceDate:'2025-03-11',provider:'Portail gouvernemental — source déclarée'});s.gouvernorat=gov(r.gouvernorat);s.source.locality=r.localite;s.source.raw=r;return s})
const osm=JSON.parse(fs.readFileSync('local-recovery/osm-pilot-review/rows.json','utf8')).map(r=>{const brand={Agil:'agil',Shell:'shell',Ola:'ola',TotalEnergies:'totalenergies',StarOil:'staroil'}[r['Enseigne FR']];if(!brand)throw Error('Enseigne OSM inconnue');return base(brand,'OSM-PILOT-'+r.sourceRow,r['Designation FR'],r.ycoord,r.xcoord,{file:'ss pilote.xlsx',sheet:'ss21102026 (2)',row:r.sourceRow,provider:'OSM — extraction fournie',raw:r})})
// Only reciprocal, unambiguous matches within 50 m are consolidated across sources.
// Every raw row is retained in provenance; ambiguous and same-source neighbours remain separate.
const government=[...agil,...shell],matches=[]
for(const o of osm){const candidates=government.filter(g=>g.brand===o.brand&&distance(g,o)<=50);if(candidates.length===1){const g=candidates[0],reverse=osm.filter(other=>other.brand===g.brand&&distance(g,other)<=50);if(reverse.length===1){g.source.additionalSources=[o.source];matches.push(o.id)}}}
const stations=[...government,...osm.filter(o=>!matches.includes(o.id))]
const rejected=stations.filter(s=>!s.brand||!s.name||!Number.isFinite(s.lat)||!Number.isFinite(s.lng)||s.lat<30||s.lat>38||s.lng<7||s.lng>13)
// Invalid coordinates are not silently corrected or placed at invented locations.
const valid=stations.filter(s=>!rejected.includes(s)),close=[]
for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++){const meters=distance(valid[i],valid[j]);if(meters<=50){close.push({a:valid[i].id,b:valid[j].id,meters:Math.round(meters*10)/10});for(const [a,b] of [[valid[i],valid[j]],[valid[j],valid[i]]]){a.source.nearbyReview??=[];a.source.nearbyReview.push(b.id)}}}
const report={deliveryDate:'2026-10-23',input:{agil:agil.length,shell:shell.length,osm:osm.length},consolidatedCrossSource:matches.length,valid:valid.length,rejected:rejected.map(s=>({id:s.id,lat:s.lat,lng:s.lng})),byBrand:Object.fromEntries(['agil','shell','ola','totalenergies','staroil'].map(b=>[b,valid.filter(s=>s.brand===b).length])),closePairs:close,services:[...new Set(valid.flatMap(s=>s.services))],governorates:[...new Set(government.map(s=>s.gouvernorat))]}
fs.writeFileSync(path.join(out,'prepared.json'),JSON.stringify(valid,null,2));fs.writeFileSync(path.join(out,'preparation-report.json'),JSON.stringify(report,null,2))
fs.writeFileSync(path.join(out,'quarantine.json'),JSON.stringify(rejected,null,2))
console.log(JSON.stringify({...report,closePairs:close.length}))
