import type { SessionUser } from '../types'
import { allows } from '../tenant/matrix-policy'
import type { PreparationInput } from './preparation'
import {LOUAGE_STATION_FORM,LOUAGE_DRIVER_FORM} from './louage-surveys'

export type LouageMissionIntent = {
  source: 'LOUAGE_DIAGNOSTIC'; tenantId: string; userId: string; matrixRevision: string
  createdAt: string; stationIds: string[]; title: string; instructions: string
  surveyForm?: 'STATION' | 'DRIVERS'
}
export function canPrepareLouageSurvey(actor: SessionUser | null): actor is SessionUser & { tenantId: string } {
  return Boolean(actor?.tenantId && actor.role !== 'SUPER_ADMIN' && allows(actor.matrix,'missions','manage') && allows(actor.matrix,'missions','update'))
}
export function usableLouageIntent(intent: LouageMissionIntent | null, actor: SessionUser | null): intent is LouageMissionIntent {
  return Boolean(intent && canPrepareLouageSurvey(actor) && intent.tenantId === actor.tenantId && intent.userId === actor.id && intent.matrixRevision === actor.matrix?.revision)
}
export function louageMissionPreparation(intent: LouageMissionIntent, actor: SessionUser | null, availableStationIds: string[]): PreparationInput {
  if (!usableLouageIntent(intent,actor)) throw Error('Cette proposition ne correspond plus à votre session ou à vos droits Missions.')
  const ids = [...new Set(intent.stationIds)], allowed = new Set(availableStationIds)
  if (!ids.length || ids.length > 2000 || ids.some(id => !allowed.has(id))) throw Error('Une station proposée est absente du périmètre Missions. Revoyez la sélection ; aucune station n’a été ajoutée.')
  return { version: 1, title: intent.title, instructions: intent.instructions, templateVersionId: intent.surveyForm==='DRIVERS'?LOUAGE_DRIVER_FORM:LOUAGE_STATION_FORM, dateStart: null, dateEnd: null, visits: ids.map(stationId => ({ stationId, assigneeId:null, coordinatorId:null })) }
}
