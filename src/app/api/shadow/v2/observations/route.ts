import {shadowRoute} from '@/lib/shadow-v2/route'
import {createShadowObservation} from '@/lib/shadow-v2/server'
import {observationCreate} from '@/lib/shadow-v2/contracts'
export const dynamic='force-dynamic'
export const POST=shadowRoute(async(request,actor)=>({observation:await createShadowObservation(actor,observationCreate.parse(await request.json()))}))
