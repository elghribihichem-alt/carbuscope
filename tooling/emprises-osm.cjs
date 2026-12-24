// Usage : node tooling/emprises-osm.cjs "tmp/export admin level tn.geojson" data/situation/emprises-tunisie.geojson
// Emprises bâties OSM → data/situation/emprises-tunisie.geojson (polygones AGGLOMERATION / ZONE_ACTIVITES + points de localités).
const fs=require('fs');const g=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const r=c=>Array.isArray(c[0])?c.map(r):[+c[0].toFixed(5),+c[1].toFixed(5)];
const out=[];
for(const f of g.features){const p=f.properties,nom=p['name:fr']||p.name||null;
  if(p.landuse&&/Polygon/.test(f.geometry.type))out.push({type:'Feature',properties:{type:['industrial','commercial','retail'].includes(p.landuse)?'ZONE_ACTIVITES':'AGGLOMERATION',landuse:p.landuse,nom,osm:p['@id']||p.id||null},geometry:{type:f.geometry.type,coordinates:r(f.geometry.coordinates)}});
  else if(p.place&&f.geometry.type==='Point')out.push({type:'Feature',properties:{type:'LOCALITE',place:p.place,nom,population:+String(p.population||'').replace(/\D/g,'')||null,osm:p['@id']||p.id||null},geometry:{type:'Point',coordinates:r(f.geometry.coordinates)}});
}
fs.writeFileSync(process.argv[3],JSON.stringify({type:'FeatureCollection',source:'© les contributeurs d’OpenStreetMap, licence ODbL',exporte:g.timestamp??null,features:out}));
const c={};for(const f of out)c[f.properties.type]=(c[f.properties.type]||0)+1;console.log(c,(fs.statSync(process.argv[3]).size/1e6).toFixed(1)+' Mo');
