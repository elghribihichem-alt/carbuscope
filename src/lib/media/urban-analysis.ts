import {haversineKm} from '@/lib/geo'
import {NETWORK_BRANDS} from '@/lib/station-statistics'
import {filterUrbanSupports,urbanCoordinate,urbanFaceFormat,urbanDelegationKey,urbanGovernorateKey,URBAN_UNKNOWN,type UrbanSupport,type UrbanFilters} from './urban-park'
export {NETWORK_BRANDS}
export const URBAN_RADII=[200,500,1000,2000,3000] as const
export type UrbanStation={id:string;code:string;name:string;brandSlug:string;brandName:string;governorat:string;delegation:string;lat:number;lng:number;status:string;statusKnown:boolean}
export type UrbanNeighbor={stationId:string;distanceM:number}
export type UrbanContext={state:'READY';stations:UrbanStation[];neighbors:Record<string,UrbanNeighbor[]>;calculableIds:string[];ownBrand:string|null;loadedAt:string;version:string;method:'URBAN-PROXIMITY-1';eligibleStations:number;invalidPositions:number;restricted:boolean;scopeLabel:string}|{state:'LOADING'|'ERROR'|'FORBIDDEN'|'DEMO';message:string}
export function buildUrbanNeighbors(supports:UrbanSupport[],input:UrbanStation[]){
 const stations=[...new Map(input.filter(s=>Object.hasOwn(NETWORK_BRANDS,s.brandSlug)&&urbanCoordinate(s.lat,s.lng)).map(s=>[s.id,s])).values()],used=new Set<string>(),neighbors:Record<string,UrbanNeighbor[]>={},calculableIds:string[]=[]
 for(const p of supports){if(p.source.kind!=='FIELD'||p.position!=='RECORDED'||!urbanCoordinate(p.lat,p.lng))continue;calculableIds.push(p.id);const nearby=stations.map(s=>({stationId:s.id,distanceM:haversineKm(p.lat!,p.lng!,s.lat,s.lng)*1000})).filter(n=>n.distanceM<=3000).sort((a,b)=>a.distanceM-b.distanceM||a.stationId.localeCompare(b.stationId));neighbors[p.id]=nearby;nearby.forEach(n=>used.add(n.stationId))}
 return {neighbors,calculableIds,stations:stations.filter(s=>used.has(s.id)),eligibleStations:stations.length}
}
export function urbanProximityReady(ctx:UrbanContext,f:UrbanFilters){return ctx.state==='READY'&&(f.network!=='SELECTED'||Boolean(f.brands?.length))&&(!['OWN','COMPETITORS'].includes(f.network??'ALL')||ctx.ownBrand!==null)}
export function urbanStationMatches(s:UrbanStation,f:UrbanFilters,own:string|null){if(f.stationState==='ACTIVE'&&(!s.statusKnown||s.status!=='ACTIVE'))return false;return f.network==='OWN'?s.brandSlug===own:f.network==='COMPETITORS'?s.brandSlug!==own:f.network==='SELECTED'?Boolean(f.brands?.includes(s.brandSlug)):true}
export function urbanNeighborsFor(p:UrbanSupport,ctx:UrbanContext,f:UrbanFilters){
 if(ctx.state!=='READY'||!urbanProximityReady(ctx,f)||!ctx.calculableIds.includes(p.id))return null
 const byId=new Map(ctx.stations.map(s=>[s.id,s]));return (ctx.neighbors[p.id]??[]).flatMap(n=>{const station=byId.get(n.stationId);return station&&urbanStationMatches(station,f,ctx.ownBrand)?[{...n,station}]:[]})
}
export function selectUrbanSupports(rows:UrbanSupport[],f:UrbanFilters,ctx:UrbanContext){const base=filterUrbanSupports(rows,f);if(!f.onlyNearby)return base;if(!urbanProximityReady(ctx,f))return [];const radius=URBAN_RADII.includes(f.radiusM as typeof URBAN_RADII[number])?f.radiusM!:1000;return base.filter(p=>urbanNeighborsFor(p,ctx,f)?.some(n=>n.distanceM<=radius))}
export type UrbanGrouping='district'|'governorat'|'delegation'|'format'|'owner'
export function urbanGroups(rows:UrbanSupport[],level:UrbanGrouping){const groups=new Map<string,{key:string;label:string;supportIds:Set<string>;faces:number;governorat?:string}>();for(const p of rows)for(const face of p.faces){const key=level==='format'?urbanFaceFormat(p,face):level==='delegation'?urbanDelegationKey(p):level==='district'?p.district||URBAN_UNKNOWN:level==='owner'?p.owner||URBAN_UNKNOWN:urbanGovernorateKey(p),label=level==='delegation'?`${p.delegation||'Délégation non renseignée'} · ${p.governorat}`:key===URBAN_UNKNOWN?'Non renseigné':level==='governorat'?p.governorat:key;const group=groups.get(key)??{key,label,supportIds:new Set<string>(),faces:0,governorat:p.governorat};group.supportIds.add(p.id);group.faces++;groups.set(key,group)}return [...groups.values()].map(g=>({key:g.key,label:g.label,supports:g.supportIds.size,faces:g.faces,governorat:g.governorat})).sort((a,b)=>b.faces-a.faces||a.label.localeCompare(b.label,'fr'))}
export function urbanCross(rows:UrbanSupport[],level:'district'|'governorat'|'delegation'){
 const formats=urbanGroups(rows,'format').map(g=>g.key),territories=urbanGroups(rows,level)
 return {formats,rows:territories.map(t=>({territory:t,cells:formats.map(format=>{const subset=filterUrbanSupports(rows,{query:'',governorat:'',delegation:'',type:'',format:'',owner:'',orientation:'',quality:'',formats:[format],...(level==='district'?{districts:[t.key]}:level==='governorat'?{governorats:[t.key]}:{delegationKeys:[t.key]})});return {format,supports:subset.length,faces:subset.reduce((n,p)=>n+p.faces.length,0)}})}))}
}
export function analyzeUrbanProximity(rows:UrbanSupport[],ctx:UrbanContext,f:UrbanFilters){
 if(ctx.state!=='READY'||!urbanProximityReady(ctx,f))return null
 const own=ctx.ownBrand,calculable=rows.filter(p=>ctx.calculableIds.includes(p.id)),details=calculable.map(p=>({support:p,neighbors:urbanNeighborsFor(p,ctx,f)??[]})),nearestDistances=new Map<string,number>()
 details.forEach(row=>row.neighbors.forEach(n=>nearestDistances.set(n.stationId,Math.min(nearestDistances.get(n.stationId)??Infinity,n.distanceM))))
 const rings=URBAN_RADII.map((radius,index)=>{
  const cumulative=new Set<string>(),mine=new Set<string>(),rivals=new Set<string>();let supports=0
  for(const row of details){const nearby=row.neighbors.filter(n=>n.distanceM<=radius);if(nearby.length)supports++;for(const n of nearby){cumulative.add(n.stationId);(n.station.brandSlug===own?mine:rivals).add(n.stationId)}}
  // Each distinct station belongs to one crown, using its nearest filtered support.
  return {radius,supports,stations:cumulative.size,own:own===null?null:mine.size,competitors:own===null?null:rivals.size,crownStations:[...nearestDistances.values()].filter(distance=>distance<=radius&&(index===0||distance>URBAN_RADII[index-1])).length}
 })
 const radius=URBAN_RADII.includes(f.radiusM as typeof URBAN_RADII[number])?f.radiusM!:1000
 const stations=new Map<string,UrbanStation>();details.forEach(row=>row.neighbors.filter(n=>n.distanceM<=radius).forEach(n=>stations.set(n.stationId,n.station)))
 return {details,rings,calculable:calculable.length,unavailable:rows.length-calculable.length,stations:[...stations.values()].sort((a,b)=>a.brandName.localeCompare(b.brandName,'fr')||a.name.localeCompare(b.name,'fr')),radius}
}
