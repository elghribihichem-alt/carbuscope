import {nomDelegStation,nomGouvStation} from './territoire/station'
import type {StationDTO} from './types'
import {stationFieldKnown} from './station-source'
import {roadLinksSchema} from './station-roads'

export type StationSection='operation'|'hours'|'services'|'identity'|'roads'
export type SectionValues={name:string;address:string;gouvernorat:string;delegation:string;lat:string;lng:string;status:StationDTO['status'];traffic:string;open24:boolean;open7j:boolean;services:string[];roadLinks:NonNullable<StationDTO['roadLinks']>}
export function stationSectionValues(s:StationDTO):SectionValues{return {name:s.name,address:s.address??'',gouvernorat:nomGouvStation(s),delegation:nomDelegStation(s),lat:String(s.lat),lng:String(s.lng),status:s.status,traffic:stationFieldKnown(s,'traffic')?String(s.traffic):'',open24:s.open24,open7j:s.open7j,services:[...s.services],roadLinks:(s.roadLinks??[]).map(row=>({...row}))}}
export function stationSectionPatch(section:StationSection,initial:StationDTO,v:SectionValues):Record<string,unknown>{
 const patch:Record<string,unknown>={}
 // Gouvernorat et délégation s'affichent sous les noms de l'enseigne (R4c) : on compare à ces noms, pas aux anciennes colonnes.
 const avant=(key:keyof SectionValues)=>key==='gouvernorat'?nomGouvStation(initial):key==='delegation'?nomDelegStation(initial):initial[key as keyof StationDTO]
 const put=(key:keyof SectionValues,value:unknown)=>{if(JSON.stringify(value)!==JSON.stringify(avant(key)))patch[key]=value}
 if(section==='operation'){
  put('status',v.status)
  if(v.traffic.trim()!==''){const n=Number(v.traffic);if(!Number.isSafeInteger(n)||n<0)throw Error('Le trafic doit être un nombre entier positif ou nul.');put('traffic',n);if(!stationFieldKnown(initial,'traffic'))patch.traffic=n}
 }
 if(section==='hours'){put('open24',v.open24);put('open7j',v.open7j);for(const key of ['open24','open7j'] as const)if(!stationFieldKnown(initial,key))patch[key]=v[key]}
 if(section==='services'){if(v.services.length>40)throw Error('40 services au maximum.');if([...initial.services].sort().join('|')!==[...v.services].sort().join('|')||!stationFieldKnown(initial,'services'))patch.services=v.services}
 if(section==='identity'){
  if(!v.name.trim()||v.name.trim().length>120)throw Error('Renseignez un nom de 1 à 120 caractères.')
  if(!v.gouvernorat.trim()||v.gouvernorat.length>80||v.address.length>200||v.delegation.length>100)throw Error('Vérifiez les champs d’adresse.')
  for(const key of ['name','address','gouvernorat','delegation'] as const)put(key,v[key].trim())
  for(const key of ['lat','lng'] as const){const n=Number(v[key]);if(!v[key].trim()||!Number.isFinite(n)||n<(key==='lat'?30:7)||n>(key==='lat'?38:13))throw Error('Les coordonnées doivent se situer en Tunisie (latitude 30–38, longitude 7–13).');put(key,n)}
 }
 if(section==='roads'){const result=roadLinksSchema.safeParse(v.roadLinks);if(!result.success)throw Error('Vérifiez les axes : 12 au maximum, sans doublon.');if(JSON.stringify(result.data)!==JSON.stringify(initial.roadLinks??[]))patch.roadLinks=result.data}
 return patch
}
