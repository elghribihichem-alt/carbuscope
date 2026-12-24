import {NextResponse,type NextRequest} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {db} from '@/lib/db'
import {requireMedia} from '../_lib'
import {urbanScenarioInput} from '@/lib/media/urban-scenario'
import {scenarioWhere,scenarioDto,scenarioFacesValid,saveUrbanScenario} from '@/lib/media/urban-scenario-server'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const g=await requireMedia(req);if('error'in g)return g.error
 if(!g.ctx.user.tenantId||g.ctx.role==='SA')return NextResponse.json({error:'Ouvrez une session enseigne pour consulter ses scénarios.'},{status:403})
 const rows=await db.mediaSimulation.findMany({where:scenarioWhere(g.ctx.user),orderBy:{updatedAt:'desc'}})
 return NextResponse.json({scenarios:rows.map(scenarioDto)})
}))
export const POST=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const g=await requireMedia(req);if('error'in g)return g.error
 if(!g.ctx.user.tenantId||!g.ctx.brandSlug||g.ctx.role==='SA')return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const input=urbanScenarioInput.safeParse(await req.json().catch(()=>null));if(!input.success)return NextResponse.json({error:input.error.issues[0]?.message??'Scénario invalide.'},{status:400})
 if(!await scenarioFacesValid(g.ctx,input.data))return NextResponse.json({error:'Une face est absente, restreinte ou appartient à un autre jeu de données.'},{status:403})
 return NextResponse.json({scenario:await saveUrbanScenario(g.ctx.user,input.data)},{status:201})
}))
