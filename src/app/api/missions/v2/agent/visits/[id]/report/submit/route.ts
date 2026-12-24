import {NextRequest} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {agentReportWrite,type ReportContext} from '@/lib/missions-v2/report-handler'
export const dynamic='force-dynamic'
export const POST=withMatrix(withTenantErrors((req:NextRequest,c:ReportContext)=>agentReportWrite(req,c,true)))
