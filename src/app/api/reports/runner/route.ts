import { NextResponse } from 'next/server'
import { validReportWorkerSecret } from '@/lib/report-mail'
import { runDuePrograms } from '@/lib/tenant/report-programming'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors(async(request:Request)=>{
  if(!validReportWorkerSecret(request.headers.get('x-report-worker-key')))return NextResponse.json({error:'Exécution indisponible.'},{status:404,headers:{'Cache-Control':'private, no-store'}})
  return NextResponse.json(await runDuePrograms(),{headers:{'Cache-Control':'private, no-store'}})
}))
