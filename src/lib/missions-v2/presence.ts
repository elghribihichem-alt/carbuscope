import {z} from 'zod'
export const PRESENCE_POLICY={radiusM:50,maxAccuracyM:30,maxAgeMs:120000,futureToleranceMs:10000} as const
export const positionInput=z.object({latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),accuracy:z.number().finite().min(0).max(100000),capturedAt:z.number().int().positive()}).strict()
export type AgentPosition=z.infer<typeof positionInput>
export function evaluatePresence(station:{lat:number;lng:number}|null,position:AgentPosition,now:number){
 const common={policy:PRESENCE_POLICY,accuracyM:position.accuracy,checkedAt:new Date(now).toISOString(),previewOnly:true as const}
 if(!station||!Number.isFinite(station.lat)||!Number.isFinite(station.lng)||station.lat<30||station.lat>38||station.lng<7||station.lng>13)return {...common,eligible:false,reason:'STATION_LOCATION_UNAVAILABLE',distanceM:null}
 const rad=(v:number)=>v*Math.PI/180,dLat=rad(position.latitude-station.lat),dLng=rad(position.longitude-station.lng),a=Math.sin(dLat/2)**2+Math.cos(rad(station.lat))*Math.cos(rad(position.latitude))*Math.sin(dLng/2)**2,distance=6371000*2*Math.atan2(Math.sqrt(Math.min(1,a)),Math.sqrt(Math.max(0,1-a))),distanceM=Math.round(distance)
 const reason=position.capturedAt>now+PRESENCE_POLICY.futureToleranceMs?'FUTURE_POSITION':now-position.capturedAt>PRESENCE_POLICY.maxAgeMs?'STALE_POSITION':position.accuracy>PRESENCE_POLICY.maxAccuracyM?'LOW_ACCURACY':distance>PRESENCE_POLICY.radiusM?'TOO_FAR':'WITHIN_RANGE'
 return {...common,eligible:reason==='WITHIN_RANGE',reason,distanceM}
}
export const PRESENCE_MESSAGES:Record<string,string>={STATION_LOCATION_UNAVAILABLE:'Les coordonnées de la station sont absentes ou à vérifier. Contactez le responsable.',FUTURE_POSITION:'L’heure de la position semble décalée. Vérifiez l’horloge de l’appareil.',STALE_POSITION:'La position est trop ancienne. Demandez une nouvelle mesure.',LOW_ACCURACY:'La précision reçue ne permet pas de confirmer la proximité. Réessayez dans de meilleures conditions.',TOO_FAR:'La position reçue est hors du rayon de proximité.',WITHIN_RANGE:'La position reçue satisfait les critères de proximité. Cela ne prouve pas à lui seul la présence physique.'}
