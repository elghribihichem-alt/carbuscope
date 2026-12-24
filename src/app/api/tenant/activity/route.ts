import {NextResponse} from 'next/server'
import {z} from 'zod'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {requireMatrix} from '@/lib/tenant/matrix'
export const dynamic='force-dynamic'
const view=z.string().regex(/^[a-z0-9-]{1,80}$/)
const schema=z.discriminatedUnion('event',[
 z.object({event:z.literal('NAVIGATE'),mode:z.enum(['portail','mobile','superadmin']),espace:view,tab:view,portalTab:view}).strict(),
 z.object({event:z.literal('PRINT_REPUTATION')}).strict(),
])
export const POST=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor?.tenantId||!actor.matrix?.enabled)return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const body=schema.safeParse(await req.json().catch(()=>null));if(!body.success)return NextResponse.json({error:'Événement invalide.'},{status:400})
 if(body.data.event==='PRINT_REPUTATION')await requireMatrix(actor,'reviews','export')
 await platformDb.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType:'CLIENT_ACTIVITY',entityId:actor.id,action:body.data.event==='NAVIGATE'?'NAVIGATE':'PRINT_REQUESTED',before:{},after:body.data}})
 return NextResponse.json({ok:true})
})
