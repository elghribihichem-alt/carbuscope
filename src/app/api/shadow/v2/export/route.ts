import { buildShadowPointsReport, DEFAULT_POINTS_FILTERS, shadowPointsFilters } from '@/lib/shadow-v2/points-report'
import {shadowRoute} from '@/lib/shadow-v2/route'
import {shadowPermission,shadowWorkspace} from '@/lib/shadow-v2/server'
export const dynamic='force-dynamic'
export const GET=shadowRoute(async(request,actor)=>{
  shadowPermission(actor,'export')
  const query = new URL(request.url).searchParams
  if (query.get('view') === 'points') {
    const filters = shadowPointsFilters.parse({
      from: query.get('from') ?? DEFAULT_POINTS_FILTERS.from,
      to: query.get('to') ?? DEFAULT_POINTS_FILTERS.to,
      governorate: query.get('governorate') ?? DEFAULT_POINTS_FILTERS.governorate,
    })
    const workspace = await shadowWorkspace(actor)
    return { generatedAt: new Date().toISOString(), report: buildShadowPointsReport(workspace, filters) }
  }
  return {generatedAt:new Date().toISOString(),workspace:await shadowWorkspace(actor)}
})
