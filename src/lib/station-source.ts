import type {StationDTO} from './types'

export type StationSource={provider:string;file:string;row:number;sheet?:string;deliveryDate:string;declaredSourceDate?:string;fieldVerified:boolean;unknownFields:string[];locality?:string;coordinateQuality?:string;sharedCoordinates?:string|number;serviceKnowledge?:Record<string,boolean>;nearbyReview?:string[];additionalSources?:unknown[];raw?:unknown}
export function parseStationSource(value:unknown):StationSource|undefined{
 if(!value||typeof value!=='object')return undefined
 const s=value as StationSource
 return typeof s.provider==='string'&&typeof s.file==='string'&&Array.isArray(s.unknownFields)?s:undefined
}
export function stationFieldKnown(s:Pick<StationDTO,'source'>,field:string){return !s.source?.unknownFields.includes(field)}
export function stationServiceKnown(s:Pick<StationDTO,'source'|'services'>,slug:string){return stationFieldKnown(s,'services')||s.services.includes(slug)||typeof s.source?.serviceKnowledge?.[slug]==='boolean'}
export function stationTrafficLabel(s:StationDTO){return stationFieldKnown(s,'traffic')?s.traffic.toLocaleString('fr-FR'):'Non renseigné'}
export function stationHoursLabel(s:StationDTO){return `${stationFieldKnown(s,'open24')?(s.open24?'24h/24':'Pas en continu'):'Horaires non renseignés'}${stationFieldKnown(s,'open7j')?s.open7j?' · 7j/7':' · Pas tous les jours':''}`}

/** Position héritée d'un fichier qui la donne approximative ou partagée par plusieurs stations : elle ne se dessine pas. */
export function positionNonQualifiee(source: StationSource | undefined): boolean {
  const quality = typeof source?.coordinateQuality === 'string' ? source.coordinateQuality.trim().toLocaleLowerCase('fr') : ''
  const shared = source?.sharedCoordinates
  return quality === 'approximation ville' || quality === 'rapprochement cartographique'
    || (typeof shared === 'number' ? shared > 0 : typeof shared === 'string' && shared.trim().toLocaleLowerCase('fr') === 'oui')
}
