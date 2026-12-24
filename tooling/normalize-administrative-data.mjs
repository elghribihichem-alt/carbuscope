import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
const sourcePath=process.argv[2]
if(!sourcePath)throw Error('Usage: node tooling/normalize-administrative-data.mjs <source.geojson>')
const source=JSON.parse(await fs.readFile(sourcePath,'utf8')),governorates=[],delegations=[],changes=[]
const districts={ 'DIS-03':'Centre Est','DIS-04':'Centre Ouest' }
for(const feature of source.features){
 const copy=structuredClone(feature),p=copy.properties,code=p['Code Délégation'],isDelegation=code.includes('-DE-')
 if(isDelegation){
  let corrected=code
  if(p['Code Gouvernorat']==='TN-73')corrected=code.replace('DIS-06-TN-72-DE-','DIS-06-TN-73-DE-')
  if(p['Code Gouvernorat']==='TN-82'&&p['Délégation FR']==='Medenine Sud')corrected='DIS-05-TN-82-DE-02'
  if(corrected!==code){changes.push({name:p['Délégation FR'],field:'Code Délégation',before:code,after:corrected});p['Code Délégation source']=code;p['Code Délégation']=corrected}
  if(p['Code Délégation']==='DIS-01-TN-11-DE-21'&&p['Délégation FR']!=='La Marsa'){changes.push({code:p['Code Délégation'],field:'Délégation FR',before:p['Délégation FR'],after:'La Marsa'});p['Délégation FR source']=p['Délégation FR'];p['Délégation FR']='La Marsa'}
  assert.ok(p['Code Délégation'].startsWith(p['Code District']+'-'+p['Code Gouvernorat']+'-DE-'))
  p.niveau='delegation';delegations.push(copy)
 }else{
  if(districts[p['Code District']]&&p.District!==districts[p['Code District']]){changes.push({code:p['Code Gouvernorat'],field:'District',before:p.District,after:districts[p['Code District']]});p['District source']=p.District;p.District=districts[p['Code District']]}
  p['Gouvernorat AR']=p['Délégation AR'];p['Gouvernorat FR']=p['Délégation FR'];delete p['Délégation AR'];delete p['Délégation FR'];delete p['Code Délégation'];p.niveau='gouvernorat';governorates.push(copy)
 }
 for(const field of ['population_2014','population_2024']){const value=Number(p[field]);assert.ok(Number.isSafeInteger(value)&&value>=0);p[field]=value}
 copy.id=isDelegation?p['Code Délégation']:p['Code Gouvernorat']
}
assert.equal(governorates.length,24);assert.equal(delegations.length,279)
assert.equal(new Set(delegations.map(f=>f.id)).size,279)
for(const g of governorates){const members=delegations.filter(f=>f.properties['Code Gouvernorat']===g.id);assert.ok(members.length);for(const field of ['population_2014','population_2024'])assert.equal(members.reduce((sum,f)=>sum+f.properties[field],0),g.properties[field]);assert.ok(members.every(f=>f.properties.District===g.properties.District))}
const out='data/administrative';await fs.mkdir(out,{recursive:true})
for(const [name,features]of [['tunisia-governorates',governorates],['tunisia-delegations',delegations]])await fs.writeFile(path.join(out,name+'.geojson'),JSON.stringify({type:'FeatureCollection',name,features}))
await fs.writeFile(path.join(out,'normalization-report.json'),JSON.stringify({source:path.basename(sourcePath),receivedOn:'2026-11-13',note:'Copies normalisées. Les géométries sont conservées. Les codes sont des identifiants source, sans certification de leur caractère officiel.',governorates:24,delegations:279,changes},null,2))
console.log(JSON.stringify({governorates:24,delegations:279,uniqueDelegationCodes:279,correctedDelegationCodes:changes.filter(c=>c.field==='Code Délégation').length,changes:changes.length,geometryChanges:0,out}))
