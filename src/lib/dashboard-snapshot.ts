import type {StationDTO} from './types'
import {stationFieldKnown} from './station-source'
import type {Mouvement} from './mouvements'
import {cleGouvStation, nomGouvStation} from './territoire/station'

/** Mouvements du marché, réduits à ce que le tableau de bord affiche. */
export type DashboardMouvement = Pick<Mouvement,'id'|'type'|'nom'|'enseigneNom'|'gouvernorat'|'le'>
export type DashboardWorkspace = {
  sessionKey:string;brand:string;brandName:string;generatedAt:string;scope:string;
  stations:StationDTO[];mouvements:DashboardMouvement[];
  permissions:{stations:boolean;competition:boolean;watch:boolean};
}
export const dashboardLocated=(s:StationDTO)=>stationFieldKnown(s,'lat')&&stationFieldKnown(s,'lng')&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=30&&s.lat<=38&&s.lng>=7&&s.lng<=13
export function dashboardSnapshot(workspace:DashboardWorkspace,governorate='all',days=90){
 const stations=workspace.stations.filter(s=>governorate==='all'||cleGouvStation(s)===governorate)
 const mine=stations.filter(s=>s.brandSlug===workspace.brand), rivals=stations.filter(s=>s.brandSlug!==workspace.brand)
 const byGov=new Map<string,{gouvernorat:string;key:string;mine:number;competitors:number;total:number}>()
 const brands=new Map<string,{brand:string;slug:string;color:string;stations:number;sharePct:number}>()
 for(const s of stations){
  const key=cleGouvStation(s),g=byGov.get(key)??{key,gouvernorat:nomGouvStation(s).trim()||'Non renseigné',mine:0,competitors:0,total:0};g.total++;if(s.brandSlug===workspace.brand)g.mine++;else g.competitors++;byGov.set(key,g)
  const slug=s.brandSlug??'unknown',b=brands.get(slug)??{slug,brand:s.brandName,color:s.brandColor,stations:0,sharePct:0};b.stations++;brands.set(slug,b)
 }
 const debut=new Date(Date.parse(workspace.generatedAt)-days*864e5).toISOString().slice(0,10)
 const mouvements=workspace.mouvements.filter(m=>m.le>=debut&&(governorate==='all'||m.gouvernorat===governorate))
 return {stations,mine,rivals,located:stations.filter(dashboardLocated),governorates:[...byGov.values()].sort((a,b)=>b.total-a.total||a.gouvernorat.localeCompare(b.gouvernorat,'fr')),brands:[...brands.values()].map(b=>({...b,sharePct:stations.length?b.stations/stations.length*100:0})).sort((a,b)=>b.stations-a.stations||a.brand.localeCompare(b.brand,'fr')),presencePct:stations.length?mine.length/stations.length*100:null,mouvements}
}
