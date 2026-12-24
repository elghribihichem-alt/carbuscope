import {shadowRoute} from '@/lib/shadow-v2/route'
import {updateShadowObservation} from '@/lib/shadow-v2/server'
import {observationUpdate} from '@/lib/shadow-v2/contracts'
export const dynamic='force-dynamic'
export const PATCH=shadowRoute(async(request,actor,id)=>{
  const input=observationUpdate.parse(await request.json())
  return {observation:await updateShadowObservation(actor,id,input.version,input.values)}
})
