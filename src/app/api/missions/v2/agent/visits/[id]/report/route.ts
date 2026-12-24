import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {NextRequest} from 'next/server'
import {agentReportRead,agentReportWrite,type ReportContext} from '@/lib/missions-v2/report-handler'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(agentReportRead))
export const PATCH=withMatrix(withTenantErrors((req:NextRequest,c:ReportContext)=>agentReportWrite(req,c)))
