import {NextRequest,NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {missionActor} from '@/lib/missions-v2/access'
import {assignedVisit,agentVisitDto} from '@/lib/missions-v2/agent'
import {positionInput,evaluatePresence,PRESENCE_MESSAGES} from '@/lib/missions-v2/presence'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(req:NextRequest,c:{params:Promise<{id:string}>})=>{const actor=missionActor(await getSessionUser()),row=await assignedVisit(actor,(await c.params).id);if(!row)return NextResponse.json({error:'Visite introuvable dans vos affectations.'},{status:404});if(['CLOSED','CANCELLED'].includes(row.campaign.status))return NextResponse.json({error:'Cette campagne est clôturée ou annulée.'},{status:409});const p=z.object({version:z.number().int().min(1),position:positionInput}).strict().safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Position invalide : coordonnées, précision et heure de capture requises.'},{status:400});if(row.version!==p.data.version)return NextResponse.json({error:'La visite a changé. Rechargez ses consignes.'},{status:409});const result=evaluatePresence(agentVisitDto(row).station,p.data.position,Date.now());return NextResponse.json({...result,message:PRESENCE_MESSAGES[result.reason],campaignStatus:row.campaign.status,canStart:false,mode:'PRECHECK_ONLY'})}))

