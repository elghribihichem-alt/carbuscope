import {SERVICE_LABELS, STATUS_LABELS, type StationDTO} from './types'
import {stationFieldKnown, stationServiceKnown} from './station-source'
import {cleGouvernorat} from './territoire/gouvernorats'
import {cleGouvStation, nomDelegStation, nomGouvStation} from './territoire/station'

export type DashboardEvent = {id:string;title:string;governorate:string;governorateCode?:string|null;observedAt:string;priority:'NORMAL'|'HIGH';verification:'SUBMITTED'|'CONFIRMED';treatment:string;type:string}
export type DashboardWorkspace = {
  sessionKey:string;brand:string;brandName:string;generatedAt:string;scope:string;
  stations:StationDTO[];events:DashboardEvent[];watchAvailable:boolean;declaredFields?:Record<string,string[]>;
  permissions:{stations:boolean;competition:boolean;watch:boolean};
}
export const dashboardLocated=(s:StationDTO)=>stationFieldKnown(s,'lat')&&stationFieldKnown(s,'lng')&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=30&&s.lat<=38&&s.lng>=7&&s.lng<=13
export function dashboardSnapshot(workspace:DashboardWorkspace,governorate='all',days=90){
 const known=(s:StationDTO,field:string)=>Boolean(s.source)&&stationFieldKnown(s,field)||Boolean(workspace.declaredFields?.[s.id]?.includes(field))
 const stations=workspace.stations.filter(s=>governorate==='all'||cleGouvStation(s)===governorate)
 const mine=stations.filter(s=>s.brandSlug===workspace.brand), rivals=stations.filter(s=>s.brandSlug!==workspace.brand)
 const byGov=new Map<string,{gouvernorat:string;key:string;mine:number;competitors:number;total:number}>()
 const brands=new Map<string,{brand:string;slug:string;color:string;stations:number;sharePct:number}>()
 for(const s of stations){
  const key=cleGouvStation(s),g=byGov.get(key)??{key,gouvernorat:nomGouvStation(s).trim()||'Non renseigné',mine:0,competitors:0,total:0};g.total++;if(s.brandSlug===workspace.brand)g.mine++;else g.competitors++;byGov.set(key,g)
  const slug=s.brandSlug??'unknown',b=brands.get(slug)??{slug,brand:s.brandName,color:s.brandColor,stations:0,sharePct:0};b.stations++;brands.set(slug,b)
 }
 const traffic=mine.filter(s=>known(s,'traffic')&&Number.isFinite(s.traffic)&&s.traffic>=0)
 const ownMissing={coordinates:mine.filter(s=>!dashboardLocated(s)).length,address:mine.filter(s=>!s.address.trim()||!known(s,'address')).length,status:mine.filter(s=>s.status==='UNKNOWN'||!known(s,'status')).length,services:mine.filter(s=>!known(s,'services')).length,territory:mine.filter(s=>!nomGouvStation(s).trim()||!nomDelegStation(s)).length,roads:mine.filter(s=>!s.roadLinks?.length).length}
 const serviceSlugs=Array.from(new Set(['boutique','lavage','vidange','pneumatique','diagnostic','toilettes','cafe',...stations.flatMap(s=>s.services)]))
 const services=serviceSlugs.map(slug=>{const summary=(rows:StationDTO[])=>{const equipped=rows.filter(s=>s.services.includes(slug)).length,documented=rows.filter(s=>known(s,'services')||equippedServiceKnown(s,slug)).length;return {equipped,documented,pct:documented?Math.round(equipped/documented*1000)/10:null}};return {slug,name:SERVICE_LABELS[slug]??slug,mine:summary(mine),rivals:summary(rivals)}}).sort((a,b)=>(b.mine.equipped+b.rivals.equipped)-(a.mine.equipped+a.rivals.equipped)||a.name.localeCompare(b.name,'fr'))
 const now=Date.parse(workspace.generatedAt),since=now-days*864e5
 const events=workspace.events.filter(e=>Date.parse(e.observedAt)>=since&&Date.parse(e.observedAt)<=now&&(governorate==='all'||(e.governorateCode??cleGouvernorat(e.governorate))===governorate)).sort((a,b)=>Number(b.priority==='HIGH')-Number(a.priority==='HIGH')||b.observedAt.localeCompare(a.observedAt)||a.id.localeCompare(b.id))
 const statuses=Object.entries(STATUS_LABELS).map(([status,name])=>({status,name,mine:mine.filter(s=>(known(s,'status')?s.status:'UNKNOWN')===status).length,competitors:rivals.filter(s=>(known(s,'status')?s.status:'UNKNOWN')===status).length}))
 return {stations,mine,rivals,located:stations.filter(dashboardLocated),governorates:[...byGov.values()].sort((a,b)=>b.total-a.total||a.gouvernorat.localeCompare(b.gouvernorat,'fr')),brands:[...brands.values()].map(b=>({...b,sharePct:stations.length?b.stations/stations.length*100:0})).sort((a,b)=>b.stations-a.stations||a.brand.localeCompare(b.brand,'fr')),statuses,services,ownMissing,trafficKnown:traffic.length,trafficMean:traffic.length?Math.round(traffic.reduce((sum,s)=>sum+s.traffic,0)/traffic.length):null,presencePct:stations.length?mine.length/stations.length*100:null,events,pending:events.filter(e=>e.verification==='SUBMITTED').length,openConfirmed:events.filter(e=>e.verification==='CONFIRMED'&&e.treatment!=='CLOSED').length,priority:events.filter(e=>e.priority==='HIGH'&&e.treatment!=='CLOSED').length}
}
function equippedServiceKnown(s:StationDTO,slug:string){return s.services.includes(slug)||Boolean(s.source)&&stationServiceKnown(s,slug)}
