import {NextResponse,type NextRequest} from 'next/server'
import {z} from 'zod'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {db} from '@/lib/db'
import {requireMedia} from '../../_lib'
import {urbanScenarioInput} from '@/lib/media/urban-scenario'
import {scenarioWhere,scenarioDto,scenarioFacesValid,saveUrbanScenario} from '@/lib/media/urban-scenario-server'
type Context={params:Promise<{id:string}>}
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest,c:Context)=>{
 const g=await requireMedia(req);if('error'in g)return g.error
 if(!g.ctx.user.tenantId||g.ctx.role==='SA')return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const row=await db.mediaSimulation.findFirst({where:{...scenarioWhere(g.ctx.user),id:(await c.params).id}})
 return row?NextResponse.json({scenario:scenarioDto(row)}):NextResponse.json({error:'Scénario introuvable.'},{status:404})
}))
export const PATCH=withMatrix(withTenantErrors(async(req:NextRequest,c:Context)=>{
 const g=await requireMedia(req);if('error'in g)return g.error
 if(!g.ctx.user.tenantId||g.ctx.role==='SA')return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const row=await db.mediaSimulation.findFirst({where:{...scenarioWhere(g.ctx.user),id:(await c.params).id}});if(!row)return NextResponse.json({error:'Scénario introuvable.'},{status:404})
 const input=z.object({version:z.string().datetime(),scenario:urbanScenarioInput}).strict().safeParse(await req.json().catch(()=>null));if(!input.success)return NextResponse.json({error:input.error.issues[0]?.message??'Scénario invalide.'},{status:400})
 if(row.status!=='BROUILLON'||row.updatedAt.toISOString()!==input.data.version)return NextResponse.json({error:'Ce scénario a changé. Rechargez sa dernière version avant de modifier.'},{status:409})
 if(!await scenarioFacesValid(g.ctx,input.data.scenario))return NextResponse.json({error:'Une face est absente, restreinte ou appartient à un autre jeu de données. Retirez-la explicitement avant d’enregistrer.'},{status:403})
 try{return NextResponse.json({scenario:await saveUrbanScenario(g.ctx.user,input.data.scenario,row)})}catch(e){if(e instanceof Error&&e.message==='SCENARIO_CONFLICT')return NextResponse.json({error:'Le scénario vient de changer. Rechargez avant de modifier.'},{status:409});throw e}
}))
