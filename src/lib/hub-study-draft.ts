'use client'
import {useAppStore} from '@/store/app-store'
import type {SessionUser} from './types'
import type {HubStudy,StudyInput} from './hub-studies'
export type StudyDraft={input:StudyInput;base:HubStudy|null;requestId:string}
const key=(actor:SessionUser|null)=>actor?.tenantId?`${actor.id}:${actor.tenantId}:${actor.role}:${actor.matrix?.revision}`:''
let pending:{owner:string;draft:StudyDraft}|null=null
// Memory only: never put private studies into persistent browser storage.
if(typeof window!=='undefined')useAppStore.subscribe((state,previous)=>{if(key(state.session)!==key(previous.session))pending=null})
export function rememberStudyDraft(actor:SessionUser|null,draft:StudyDraft){const owner=key(actor);if(owner&&owner===key(useAppStore.getState().session))pending={owner,draft:structuredClone(draft)}}
export function readStudyDraft(actor:SessionUser|null):StudyDraft|null{if(!pending)return null;if(pending.owner!==key(actor)||key(actor)!==key(useAppStore.getState().session)){pending=null;return null}return structuredClone(pending.draft)}
export function clearStudyDraft(actor:SessionUser|null){if(pending?.owner===key(actor))pending=null}
