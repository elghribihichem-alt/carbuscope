import {NextResponse} from 'next/server'
import {z,ZodError} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {db} from '@/lib/db'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {reportDefinition} from '@/lib/report-center'
import {centerPdfResponse} from '@/lib/center-pdf'
import {readCenter,centerSnapshot,createCenterReport,changeCenterReport,exportCenterReport,createReportPlan,ReportConflict} from '@/lib/tenant/report-center'
export const dynamic='force-dynamic'
const title=z.string().trim().min(3).max(120)
const create=z.discriminatedUnion('kind',[z.object({kind:z.literal('report'),title,definition:reportDefinition,parentId:z.string().uuid().optional()}).strict(),z.object({kind:z.literal('plan'),name:title,definition:reportDefinition,frequency:z.enum(['WEEKLY','MONTHLY'])}).strict()])
const change=z.object({id:z.string().uuid(),version:z.number().int().min(1),action:z.enum(['draft','finalize','archive','refresh','update']),title:title.optional(),definition:reportDefinition.optional()}).strict().refine(v=>v.action==='update'||!v.title&&!v.definition,{message:'La modification des paramètres exige une action de mise à jour.'})
async function handle(req:Request){try{
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 const url=new URL(req.url)
 if(req.method==='GET'){
  if(url.searchParams.has('preview'))return NextResponse.json({snapshot:await centerSnapshot(actor,reportDefinition.parse(JSON.parse(url.searchParams.get('preview')!)))})
  if (url.searchParams.has('download')) {
   const format = url.searchParams.get('format')
   if (format !== null && format !== 'pdf') return NextResponse.json({error:'Les rapports sont disponibles en PDF.'},{status:400})
   const report = await exportCenterReport(actor,z.string().uuid().parse(url.searchParams.get('download')))
   return centerPdfResponse(report)
  }
  const [state,legacy]=await Promise.all([readCenter(actor),db.report.findMany({orderBy:{createdAt:'desc'},take:100,select:{id:true,name:true,type:true,createdAt:true}})])
  return NextResponse.json({...state,legacy:legacy.map(r=>({...r,createdAt:r.createdAt.toISOString()}))})
 }
 if(req.method==='POST'){const body=create.parse(await req.json());return NextResponse.json(body.kind==='report'?{report:await createCenterReport(actor,body.title,body.definition,body.parentId)}:{plan:await createReportPlan(actor,body.name,body.definition,body.frequency)},{status:201})}
 const body=change.parse(await req.json());return NextResponse.json({report:await changeCenterReport(actor,body.id,body.version,body.action,body)})
}catch(e){if(e instanceof ZodError||e instanceof SyntaxError)return NextResponse.json({error:e instanceof ZodError?e.issues[0]?.message:'Paramètres invalides.'},{status:400});if(e instanceof ReportConflict)return NextResponse.json({error:e.message},{status:409});throw e}}
export const GET=withMatrix(withTenantErrors(handle))
export const POST=withMatrix(withTenantErrors(handle))
export const PATCH=withMatrix(withTenantErrors(handle))
