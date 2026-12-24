import {shadowRoute} from '@/lib/shadow-v2/route'
import {createShadowSite} from '@/lib/shadow-v2/server'
import {siteInput} from '@/lib/shadow-v2/contracts'
export const dynamic='force-dynamic'
export const POST=shadowRoute(async(request,actor)=>({site:await createShadowSite(actor,siteInput.parse(await request.json()))}))
