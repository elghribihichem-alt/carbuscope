import {shadowRoute} from '@/lib/shadow-v2/route'
import {actOnShadowObservation} from '@/lib/shadow-v2/server'
import {observationAction} from '@/lib/shadow-v2/contracts'
export const dynamic='force-dynamic'
export const POST=shadowRoute(async(request,actor,id)=>({observation:await actOnShadowObservation(actor,id,observationAction.parse(await request.json()))}))
