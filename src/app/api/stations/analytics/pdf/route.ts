import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {requireMatrix} from '@/lib/tenant/matrix'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {platformDb} from '@/lib/db'
import {definitionSchema} from '@/lib/station-statistics'
import {statisticsSnapshot,requireStatisticsTenant} from '@/lib/tenant/station-statistics'
import {statisticsPdf} from '@/lib/station-statistics-pdf'
import {nomsEnseigne} from '@/lib/territoire/referentiel'
export const dynamic='force-dynamic'
const schema=z.object({definition:definitionSchema,title:z.string().trim().min(3).max(120).optional()}).strict()
export const POST=withMatrix(async(req:Request)=>{
 try{
  const actor=await getSessionUser();requireStatisticsTenant(actor);await requireMatrix(actor,'reports','export')
  const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:'Analyse requise.'},{status:400})
  const snapshot=await statisticsSnapshot(actor,parsed.data.definition),title=parsed.data.title??'Statistiques du réseau'
  const noms=(await nomsEnseigne(actor.tenantId)).noms
  const pdf=statisticsPdf(snapshot,title,actor.name,code=>noms.get(code))
  await platformDb.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType:'STATION_STATISTICS',entityId:'live',action:'EXPORT_PDF',before:{},after:{title,capturedAt:snapshot.generatedAt,count:snapshot.result.total}}})
  return new Response(pdf,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="black-baril-statistiques.pdf"','Cache-Control':'private, no-store'}})
 }catch(error){if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403});throw error}
})
