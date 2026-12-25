import { getSessionUser } from '@/lib/auth'
import { lirePhoto, reponsePhoto } from '@/lib/stockage'
import { photoVisible } from '@/lib/tenant/depots-regie'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
export const GET = withMatrix(withTenantErrors(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => { const { id } = await params, tenantId = await photoVisible(await getSessionUser(), id); return reponsePhoto(tenantId ? await lirePhoto(tenantId, id) : null) }))
