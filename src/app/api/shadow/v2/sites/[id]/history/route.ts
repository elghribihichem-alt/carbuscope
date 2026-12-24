import {shadowRoute} from '@/lib/shadow-v2/route'
import {shadowSiteHistory} from '@/lib/shadow-v2/server'
export const dynamic='force-dynamic'
export const GET=shadowRoute(async(_request,actor,id)=>({events:await shadowSiteHistory(actor,id)}))
