import {z} from 'zod'
import {positionInput} from './presence'

export const launchInput=z.object({version:z.number().int().min(1)}).strict()
export const startInput=z.object({version:z.number().int().min(1),position:positionInput}).strict()
export class MissionWorkflowError extends Error {
 constructor(message:string,public status=409){super(message)}
}
export function tunisDay(now:Date){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
 const value=(type:string)=>parts.find(p=>p.type===type)!.value
 return `${value('year')}-${value('month')}-${value('day')}`
}
export function withinCampaignPeriod(start:Date|null,end:Date|null,now:Date){
 if(!start||!end)return false
 const day=tunisDay(now)
 return day>=start.toISOString().slice(0,10)&&day<=end.toISOString().slice(0,10)
}
