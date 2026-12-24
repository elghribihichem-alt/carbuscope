import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import assert from 'node:assert/strict'
const cache=new Map()
function load(file){
 const full=path.resolve(file);if(cache.has(full))return cache.get(full)
 if(full.endsWith('.json'))return JSON.parse(fs.readFileSync(full,'utf8'))
 const unit={exports:{}};cache.set(full,unit.exports)
 const require=specifier=>{const base=specifier.startsWith('@/')?path.resolve('src',specifier.slice(2)):path.resolve(path.dirname(full),specifier);return load(fs.existsSync(base)?base:base+'.ts')}
 new Function('exports','require',ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(unit.exports,require)
 return unit.exports
}
const {defaultNetworkState,buildNetworkSchedule,networkAt,networkHours,networkProximity,networkContacts,networkPosition}=load('src/lib/louage-network.ts')
const {demoLouageLines}=load('src/lib/louages.ts'),{buildPlaybackPlan}=load('src/lib/louage-playback.ts')
const lines=demoLouageLines().map(line=>({...line,geometry:null,distanceKind:'HYPOTHESIS'})),state=defaultNetworkState(),schedule=buildNetworkSchedule(lines,state)
const day=networkAt(schedule,1440),hours=networkHours(schedule)
assert.equal(day.completed,574);assert.equal(day.active,0);assert.equal(day.vehicles,122);assert.equal(day.km,37864);assert(Math.abs(day.litres-3748.536)<1e-8)
assert.equal(networkAt(schedule,0).started,0);assert.equal(networkAt(schedule,NaN).started,0)
for(const field of ['km','litres'])assert(Math.abs(hours.reduce((sum,row)=>sum+row[field],0)-day[field])<1e-7,field+' conservation')
assert.equal(hours.reduce((sum,row)=>sum+row.departures,0),day.started)
for(const vehicle of new Set(schedule.trips.map(trip=>trip.vehicleId))){const trips=schedule.trips.filter(trip=>trip.vehicleId===vehicle).sort((a,b)=>a.departure-b.departure);for(let i=0;i<trips.length;i++){assert(trips[i].departure>=360);assert(trips[i].arrival<=1320+1e-8);if(i){assert(trips[i].departure>=trips[i-1].arrival+10-1e-8);assert.equal(trips[i].origin.id,trips[i-1].destination.id)}}}
for(const profile of ['normal','weekend','aid','ramadan','vacances','marche']){const value=buildNetworkSchedule(lines,{...state,profile});assert.equal(value.trips.length,574);assert.equal(networkAt(value,1440).km,day.km)}
assert.notEqual(buildNetworkSchedule(lines,{...state,profile:'aid'}).trips[0].departure,schedule.trips[0].departure)
assert.equal(buildNetworkSchedule(lines,{...state,speed:'49'}).trips.length,0)
assert.equal(buildNetworkSchedule(lines,{...state,opening:'22',closing:'6'}).trips.length,0)
assert.equal(buildNetworkSchedule(lines,{...state,speed:'50',opening:'6',closing:'7'}).trips.length,0)
assert.equal(buildNetworkSchedule(lines,{...state,selectedIds:[]}).trips.length,0)
assert.equal(networkAt(buildNetworkSchedule(lines,{...state,consumption:''}),1440).litres,null)
assert.equal(networkAt(buildNetworkSchedule(lines,{...state,consumption:'0'}),1440).litres,null)
assert.equal(buildNetworkSchedule(lines,{...state,ops:{[lines[0].id]:{fleet:'86',outward:'4',inward:'1'}}}).trips.length,144)
const reverseOnly=buildNetworkSchedule([lines[0]],{...state,ops:{[lines[0].id]:{fleet:'1',outward:'0',inward:'1'}}});assert.equal(reverseOnly.trips[0].origin.id,lines[0].destination.id)
const feature=coordinates=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates}}),collection=features=>({type:'FeatureCollection',features})
const a=[10,35],b=[10.01,35],c=[10.02,35],d=[10.03,35],plan=buildPlaybackPlan(collection([feature([a,b]),feature([c,d])]),a,d)
const sourced={...lines[0],id:'REAL-PART',origin:{id:'a',name:'A',governorate:'',lat:35,lng:10},destination:{id:'d',name:'D',governorate:'',lat:35,lng:10.03},fleet:1,outward:1,inward:1,distanceKm:plan.sourceMetres/1000,geometry:plan,distanceKind:'PARTIAL'}
const station=(id,lng)=>({id,lat:35,lng}),along=[station('edge',10.005),station('gap',10.015)]
assert.deepEqual(networkProximity([sourced],along,50,'corridor').map(hit=>hit.stationId),['edge'])
assert.equal(networkProximity(lines,along,10000,'corridor').length,0,'No schematic corridor proximity')
assert.equal(networkProximity([sourced],along,NaN,'corridor').length,0)
assert.equal(networkProximity([sourced],[station('a',10)],50,'gares')[0].fraction,0)
assert.equal(networkProximity([sourced],[station('d',10.03)],50,'gares')[0].fraction,1)
const sourceSchedule=buildNetworkSchedule([sourced],state),hit=networkProximity([sourced],along,50,'corridor'),allContacts=networkContacts(sourceSchedule,hit,1440)
assert.equal(allContacts.length,1);assert.equal(allContacts[0].passages,2);assert.equal(networkContacts(sourceSchedule,hit,0).length,0)
const other={...sourced,id:'OTHER'},both=buildNetworkSchedule([sourced,other],state),dedup=networkContacts(both,networkProximity([sourced,other],along,50,'corridor'),1440)
assert.equal(dedup.length,1);assert.equal(dedup[0].passages,4);assert.equal(dedup[0].lineIds.size,2);assert.equal(networkAt(both,1440).vehicles,2)
const reverse=sourceSchedule.trips.find(trip=>trip.direction==='inward'),threshold=reverse.departure+(reverse.arrival-reverse.departure)*(1-hit[0].fraction)
assert.equal(networkContacts(sourceSchedule,hit,threshold-.001)[0].passages,1);assert.equal(networkContacts(sourceSchedule,hit,threshold+.001)[0].passages,2)
assert.equal(networkPosition(sourced,plan.steps.find(step=>step.gap).beforeMetres/plan.sourceMetres),null,'No vehicle across a missing portion')
assert.equal(networkAt(buildNetworkSchedule([{...sourced,geometry:null}],state),1440).started,0)
const pilot=buildPlaybackPlan(JSON.parse(fs.readFileSync('public/maps/louages/kairsou.geojson','utf8')),[10.088357,35.679157],[10.636622,35.809485])
assert(pilot.sourceMetres>59000&&pilot.sourceMetres<60000);assert.equal(pilot.gaps,29)
const actual=buildNetworkSchedule([{...sourced,geometry:pilot,distanceKm:pilot.sourceMetres/1000}],state)
assert(Math.abs(networkAt(actual,1440).km-2*pilot.sourceMetres/1000)<1e-7)
console.log(JSON.stringify({checks:'Alternating feasible rotations, 24h conservation, per-line fleet identities, occasions preserve volumes, missing energy, blocked invalid inputs, gap/schematic exclusion, unique fuel stations and reverse passage timing',demoDay:day,sourceKm:pilot.sourceMetres/1000}))
