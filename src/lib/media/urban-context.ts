import {createHash} from 'node:crypto'
import {allows} from '@/lib/tenant/matrix-policy'
import {loadTenantStations} from '@/lib/tenant/stations'
import {serializeStation} from '@/lib/serialize'
import {stationFieldKnown} from '@/lib/station-source'
import {nomDelegStation,nomGouvStation} from '@/lib/territoire/station'
import {urbanCoordinate} from './urban-park'
import {buildUrbanNeighbors,NETWORK_BRANDS,type UrbanContext,type UrbanStation} from './urban-analysis'
import {loadUrbanPark} from './urban-reference'
import type {MediaCtx} from './permissions'
export async function loadUrbanContext(ctx:MediaCtx):Promise<UrbanContext>{
 if(ctx.role!=='SA'&&!allows(ctx.user.matrix,'stations'))return {state:'FORBIDDEN',message:'Votre Matrice ne permet pas la lecture du référentiel des stations. Les analyses du parc restent accessibles.'}
 const [supports,source]=await Promise.all([loadUrbanPark(ctx),loadTenantStations(ctx.user)]),rows=source.map(serializeStation).filter(s=>s.brandSlug&&Object.hasOwn(NETWORK_BRANDS,s.brandSlug)),located=rows.filter(s=>stationFieldKnown(s,'lat')&&stationFieldKnown(s,'lng')&&urbanCoordinate(s.lat,s.lng)),stations:UrbanStation[]=located.map(s=>({id:s.id,code:s.code,name:s.name,brandSlug:s.brandSlug!,brandName:s.brandName,governorat:nomGouvStation(s),delegation:nomDelegStation(s),lat:s.lat,lng:s.lng,status:s.status,statusKnown:stationFieldKnown(s,'status')})),data=buildUrbanNeighbors(supports,stations),scope=ctx.user.matrix?.stationScope
 return {state:'READY',...data,ownBrand:ctx.brandSlug&&Object.hasOwn(NETWORK_BRANDS,ctx.brandSlug)?ctx.brandSlug:null,loadedAt:new Date().toISOString(),version:createHash('sha256').update(JSON.stringify({supports:supports.map(p=>[p.id,p.lat,p.lng,p.position]),stations})).digest('hex'),method:'URBAN-PROXIMITY-1',invalidPositions:rows.length-located.length,restricted:ctx.role!=='SA'&&scope?.type!=='ALL',scopeLabel:scope?.type==='OWN_NETWORK'?'Stations de votre enseigne uniquement':scope?.type==='GOVERNORATS'?'Stations des gouvernorats autorisés':'Référentiel autorisé de votre espace'}
}
