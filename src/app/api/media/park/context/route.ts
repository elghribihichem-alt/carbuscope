import {NextResponse,type NextRequest} from 'next/server'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {requireMedia} from '../../_lib'
import {loadUrbanContext} from '@/lib/media/urban-context'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:NextRequest)=>{const guard=await requireMedia(req);if('error'in guard)return guard.error;if([...req.nextUrl.searchParams.keys()].length)return NextResponse.json({error:'Paramètres inattendus.'},{status:400});return NextResponse.json(await loadUrbanContext(guard.ctx),{headers:{'Cache-Control':'private, no-store'}})}))
