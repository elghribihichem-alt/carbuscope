import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
export const dynamic='force-dynamic'
export const GET=withMatrix(async()=>{const actor=await getSessionUser();return NextResponse.json({access:actor?.matrix??null})})
