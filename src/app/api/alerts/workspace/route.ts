import {NextResponse} from 'next/server'
import {ZodError} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {watchWorkspace,mutateWatch} from '@/lib/tenant/watch-workspace'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async()=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});return NextResponse.json(await watchWorkspace(actor),{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})}))
async function mutate(req:Request){const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});try{const result=await mutateWatch(actor,await req.json(),req.method==='POST');return NextResponse.json(result,{status:'conflict'in result?409:200})}catch(e){if(e instanceof ZodError||e instanceof SyntaxError)return NextResponse.json({error:'Données de veille invalides.'},{status:400});throw e}}
export const POST=withMatrix(withTenantErrors(mutate))
export const PATCH=withMatrix(withTenantErrors(mutate))
