import {NextResponse} from 'next/server'
import {z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
import {definitionSchema} from '@/lib/station-statistics'
import {readStatisticsDocuments,createStatisticsDocument,requireStatisticsTenant} from '@/lib/tenant/station-statistics'
export const dynamic='force-dynamic'
const createSchema=z.object({title:z.string().trim().min(3).max(120),definition:definitionSchema}).strict()
async function handle(req:Request){
 try{
  const actor=await getSessionUser();requireStatisticsTenant(actor)
  if(req.method==='GET')return NextResponse.json({documents:await readStatisticsDocuments(actor)})
  const parsed=createSchema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message},{status:400})
  return NextResponse.json({document:await createStatisticsDocument(actor,parsed.data)},{status:201})
 }catch(error){if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403});throw error}
}
export const GET=withMatrix(handle)
export const POST=withMatrix(handle)
