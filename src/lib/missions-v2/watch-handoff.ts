import type {SessionUser} from '../types'
import type {PreparationInput} from './preparation'
import type {WatchEvent} from '../watch-workspace'
import {allows} from '../tenant/matrix-policy'
export const WATCH_TEMPLATE_ID='watch-verification-v1'
export type WatchMissionIntent={source:'WATCH_EVENT'|'INTELLIGENCE_CASE';caseIds?:string[];tenantId:string;userId:string;matrixRevision:string;createdAt:string;stationIds:string[];eventIds:string[];title:string;instructions:string}
export function canPrepareWatchMission(actor:SessionUser|null):actor is SessionUser&{tenantId:string}{return Boolean(actor?.tenantId&&actor.role!=='SUPER_ADMIN'&&allows(actor.matrix,'watch')&&allows(actor.matrix,'missions','manage')&&allows(actor.matrix,'missions','update'))}
export function usableWatchIntent(intent:WatchMissionIntent|null,actor:SessionUser|null):intent is WatchMissionIntent{return Boolean(intent&&actor&&(intent.source==='WATCH_EVENT'?canPrepareWatchMission(actor):intent.source==='INTELLIGENCE_CASE'&&Boolean(actor?.tenantId&&actor.role!=='SUPER_ADMIN'&&(allows(actor.matrix,'reviews')||allows(actor.matrix,'watch'))&&allows(actor.matrix,'missions','manage')&&allows(actor.matrix,'missions','update')&&intent.caseIds?.length&&intent.caseIds.length<=20))&&intent.tenantId===actor.tenantId&&intent.userId===actor.id&&intent.matrixRevision===actor.matrix?.revision)}
export function makeWatchIntent(events:WatchEvent[],actor:SessionUser|null):WatchMissionIntent{
 if(!canPrepareWatchMission(actor))throw Error('Les droits Veille / Consulter et Missions / Administrer et Modifier sont requis.')
 if(!events.length||events.length>20||events.some(e=>!e.stationId||e.archived))throw Error('Sélectionnez un à vingt dossiers rattachés à des stations. Les événements territoriaux restent à étudier séparément.')
 const stationIds=[...new Set(events.map(e=>e.stationId))]
 const lines=events.map(e=>`Dossier ${e.id} : ${e.title}. Source : ${e.source}. Constat à vérifier : ${e.after}`)
 const identifiers=events.map(e=>e.id).join(', ')
 const header=`Vérification terrain des signalements de veille. Références des dossiers : ${identifiers}.\nLes constats de visite devront être validés dans Missions ; ils ne confirment pas automatiquement les dossiers de veille.\n`
 if(header.length>2000)throw Error('Les références des dossiers dépassent la capacité des consignes. Réduisez la sélection pour conserver toutes les références.')
 return {source:'WATCH_EVENT',tenantId:actor.tenantId,userId:actor.id,matrixRevision:actor.matrix!.revision,createdAt:new Date().toISOString(),eventIds:events.map(e=>e.id),stationIds,title:`Vérification de veille · ${stationIds.length} station(s)`,instructions:(header+lines.join('\n')).slice(0,2000)}
}
export function watchMissionPreparation(intent:WatchMissionIntent,actor:SessionUser|null,availableStationIds:string[]):PreparationInput{
 if(!usableWatchIntent(intent,actor))throw Error('La proposition ne correspond plus à votre session ou à vos droits actuels.')
 const ids=[...new Set(intent.stationIds)],allowed=new Set(availableStationIds)
 if(!ids.length||ids.length>20||ids.some(id=>!allowed.has(id)))throw Error('Une station proposée est hors du périmètre Missions. Aucune station n’a été ajoutée.')
 return {version:1,title:intent.title,instructions:intent.instructions,...(intent.source==='INTELLIGENCE_CASE'?{intelligenceCaseIds:intent.caseIds}:{}),templateVersionId:WATCH_TEMPLATE_ID,dateStart:null,dateEnd:null,visits:ids.map(stationId=>({stationId,assigneeId:null,coordinatorId:null}))}
}
