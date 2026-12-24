import type {StationDTO} from '@/lib/types'
import {formatDateFr} from './station-utils'
export function StationSourceInfo({station:s}:{station:StationDTO}){
 if(!s.source)return null
 return <p className="text-xs text-muted-foreground">Source : {s.source.provider} · {s.source.file} · ligne {s.source.row}. Livraison : {formatDateFr(s.source.deliveryDate)}{s.source.declaredSourceDate?` · date de source déclarée : ${formatDateFr(s.source.declaredSourceDate)}`:''}. {s.source.coordinateQuality?`Position : ${s.source.coordinateQuality}. `:''}Vérification terrain à compléter.{s.source.nearbyReview?.length?' Proximité avec une autre fiche : rapprochement à vérifier.':''}</p>
}
