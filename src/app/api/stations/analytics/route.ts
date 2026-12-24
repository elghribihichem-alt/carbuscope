import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {definitionSchema} from '@/lib/station-statistics'
import {readStatisticsDocuments,createStatisticsDocument,changeStatisticsDocument,requireStatisticsTenant,StatisticsConflict} from '@/lib/tenant/station-statistics'
export const dynamic='force-dynamic'
const title=z.string().trim().min(3).max(120)
const createSchema=z.object({kind:z.enum(['analysis','report']),title,definition:definitionSchema,parentId:z.string().uuid().optional()}).strict()
const updateSchema=z.object({id:z.string().uuid(),version:z.number().int().min(1),action:z.enum(['refresh','draft','finalize','archive','update']),title:title.optional(),definition:definitionSchema.optional()}).strict()
async function handle(req:Request){
 try{
  const actor=await getSessionUser();requireStatisticsTenant(actor)
  if(req.method==='GET')return NextResponse.json({documents:await readStatisticsDocuments(actor)})
  const body=await req.json().catch(()=>null)
  if(req.method==='POST'){const parsed=createSchema.safeParse(body);if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message},{status:400});return NextResponse.json({document:await createStatisticsDocument(actor,parsed.data)},{status:201})}
  const parsed=updateSchema.safeParse(body);if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message},{status:400})
  return NextResponse.json({document:await changeStatisticsDocument(actor,parsed.data)})
 }catch(error){if(error instanceof StatisticsConflict)return NextResponse.json({error:error.message},{status:409});if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403});throw error}
}
export const GET=withMatrix(handle)
export const POST=withMatrix(handle)
export const PATCH=withMatrix(handle)
