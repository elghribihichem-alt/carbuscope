import {shadowRoute} from '@/lib/shadow-v2/route'
import {updateShadowSite} from '@/lib/shadow-v2/server'
import {siteUpdate} from '@/lib/shadow-v2/contracts'
export const dynamic='force-dynamic'
export const PATCH=shadowRoute(async(request,actor,id)=>{
  const input=siteUpdate.parse(await request.json())
  return {site:await updateShadowSite(actor,id,input.version,input.values)}
})
