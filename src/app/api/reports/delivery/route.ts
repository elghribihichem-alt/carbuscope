import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { centerPdfResponse } from '@/lib/center-pdf'
import { deliveredReport } from '@/lib/tenant/report-programming'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(request:Request)=>{
  const query=new URL(request.url).searchParams
  const token=query.get('token'), id=z.string().uuid().safeParse(query.get('run'))
  const report=await deliveredReport(token?null:await getSessionUser(),id.success?id.data:null,token)
  return report?centerPdfResponse(report):NextResponse.json({error:'Lien indisponible ou expiré. Ouvrez votre session pour un rapport interne.'},{status:404,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
}))
