import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {requireMatrix} from '@/lib/tenant/matrix'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {platformDb} from '@/lib/db'
import {definitionSchema} from '@/lib/station-statistics'
import {readStatisticsDocument,statisticsSnapshot,requireStatisticsTenant} from '@/lib/tenant/station-statistics'
import {statisticsPdf} from '@/lib/station-statistics-pdf'
import {nomsEnseigne} from '@/lib/territoire/referentiel'
export const dynamic='force-dynamic'
const schema=z.object({id:z.string().uuid().optional(),definition:definitionSchema.optional(),title:z.string().trim().min(3).max(120).optional()}).strict()
export const POST=withMatrix(async(req:Request)=>{
 try{
  const actor=await getSessionUser();requireStatisticsTenant(actor);await requireMatrix(actor,'reports','export')
  const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success||!parsed.data.id&&!parsed.data.definition)return NextResponse.json({error:'Rapport ou analyse requis.'},{status:400})
  const body=parsed.data,doc=body.id?await readStatisticsDocument(actor,body.id):null
  if(body.id&&(!doc||doc.kind!=='report'||!doc.snapshot))return NextResponse.json({error:'Rapport introuvable.'},{status:404})
  const snapshot=doc?.snapshot??await statisticsSnapshot(actor,body.definition!),title=doc?.title??body.title??'Statistiques du réseau'
  const noms=(await nomsEnseigne(actor.tenantId)).noms
  const pdf=statisticsPdf(snapshot,title,doc?.state??'DRAFT',doc?.version??1,actor.name,code=>noms.get(code))
  await platformDb.tenantDataAudit.create({data:{tenantId:actor.tenantId,actorId:actor.id,actorName:actor.name,entityType:'STATION_STATISTICS',entityId:doc?.id??'live',action:'EXPORT_PDF',before:{},after:{title,version:doc?.version??1,capturedAt:snapshot.generatedAt,count:snapshot.result.total,state:doc?.state??'DRAFT'}}})
  return new Response(pdf,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="black-baril-statistiques.pdf"','Cache-Control':'private, no-store'}})
 }catch(error){if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403});throw error}
})
