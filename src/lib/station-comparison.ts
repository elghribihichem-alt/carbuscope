import {REPERES,libelleSituation} from './situation'
import {libelleClasse} from './station-classification'
import type {StationDTO} from './types'
import {SERVICE_LABELS,STATUS_LABELS} from './types'
import {stationFieldKnown,stationHoursLabel,stationServiceKnown} from './station-source'

export const MAX_COMPARE_STATIONS=6
export type ComparisonRow={key:string;label:string;values:string[]}
export type ServiceComparisonRow=ComparisonRow&{states:('yes'|'no'|'unknown')[];documentedDifference:boolean}
export function comparisonDate(value:string|null|undefined){if(!value||!Number.isFinite(Date.parse(value)))return 'Non renseignée';return new Date(value).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Tunis'})}
export function comparisonRows(stations:StationDTO[]){
 const row=(key:string,label:string,get:(s:StationDTO)=>string):ComparisonRow=>({key,label,values:stations.map(get)})
 const summary=[
  row('status','État déclaré',s=>STATUS_LABELS[s.status]??'Non renseigné'),
  row('situation','Situation',s=>[libelleSituation(s),...(s.reperes??[]).map(k=>REPERES[k])].join(' · ')),
  row('category','Classe',s=>s.classification?`${libelleClasse(s)}${s.classification.provisoire?' (provisoire)':''}`:'À classer'),
  row('territory','Gouvernorat / délégation',s=>[s.gouvernorat,s.delegation].filter(Boolean).join(' · ')||'Non renseigné'),
  row('road','Réseau routier',s=>s.roadLinks?.map(r=>r.code).join(' · ')||'Non renseigné'),
  row('hours','Horaires',stationHoursLabel),
  row('traffic','Trafic captif / jour',s=>stationFieldKnown(s,'traffic')?`${s.traffic.toLocaleString('fr-FR')} véh./j`:'Non renseigné'),
  row('reviews','Avis collectés',s=>s.reviewsCount>0?`${s.rating.toLocaleString('fr-FR',{maximumFractionDigits:1})}/5 · ${s.reviewsCount} avis`:'Aucun avis collecté'),
  row('services','Services mentionnés',s=>s.services.length?`${s.services.length} renseigné${s.services.length>1?'s':''}`:stationFieldKnown(s,'services')?'Aucun déclaré':'Non renseignés'),
 ]
 const provenance=[
  row('address','Adresse',s=>s.address||'Non renseignée'),
  row('coordinates','Coordonnées GPS',s=>`${s.lat.toFixed(6)} N · ${s.lng.toFixed(6)} E`),
  row('quality','Qualité de position',s=>s.source?.coordinateQuality??'Non renseignée'),
  row('file','Fichier source',s=>s.source?.file??'Non renseigné'),
  row('sourceRow','Ligne source',s=>s.source?.row?String(s.source.row):'Non renseignée'),
  row('delivery','Livraison',s=>comparisonDate(s.source?.deliveryDate)),
  row('sourceDate','Date de source déclarée',s=>comparisonDate(s.source?.declaredSourceDate)),
  row('verification','Vérification déclarée',s=>comparisonDate(s.lastVerified)),
 ]
 const priority=['boutique','cafe','lavage','gonflage','toilettes','vidange','atm','parking','recharge']
 const keys=[...new Set(stations.flatMap(s=>[...s.services,...Object.keys(s.source?.serviceKnowledge??{})]))].sort((a,b)=>{const ai=priority.indexOf(a),bi=priority.indexOf(b);return (ai<0?99:ai)-(bi<0?99:bi)||(SERVICE_LABELS[a]??a).localeCompare(SERVICE_LABELS[b]??b,'fr')})
 const services:ServiceComparisonRow[]=keys.map(key=>{
  const states=stations.map(s=>s.services.includes(key)?'yes':stationServiceKnown(s,key)?'no':'unknown') as ServiceComparisonRow['states']
  return {key,label:SERVICE_LABELS[key]??key,states,values:states.map(s=>({yes:'Oui',no:'Non',unknown:'Non renseigné'}[s])),documentedDifference:states.includes('yes')&&states.includes('no')}
 })
 return {summary,provenance,services}
}
