import {shadowRoute} from '@/lib/shadow-v2/route'
import {shadowWorkspace} from '@/lib/shadow-v2/server'
export const dynamic='force-dynamic'
export const GET=shadowRoute(async(_request,actor)=>shadowWorkspace(actor))
