import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {matrixRoutePolicy} from './matrix-routes'
import {requireMatrix} from './matrix'
import {TenantScopeError} from './prisma-scope'
import {auditRequest} from './request-audit'
import {allows} from './matrix-policy'

export function withMatrix<T extends (...args:any[])=>Promise<any>>(handler:T):T{
 return (async(...args:Parameters<T>)=>{
  const req=args[0] as Request
  const policy=matrixRoutePolicy(new URL(req.url).pathname,req.method)
  const actor=await getSessionUser()
  return auditRequest(actor,req,async()=>{
  try{
   // Public intake/share capabilities keep their own validation; public catalogue
   // reads still obey a signed-in tenant's Matrice.
   if(policy.public&&policy.module===null)return handler(...args)
   if(!actor&&!policy.public)return NextResponse.json({error:'Connexion requise.'},{status:401})
   if(policy.retired)return NextResponse.json({error:'Ce parcours de démonstration a été remplacé. Actualisez BLACK BARIL pour utiliser le recensement documenté.',replacement:'/api/shadow/v2/workspace'},{status:410})
   if(actor?.role==='SUPER_ADMIN')return handler(...args)
   if(!actor&&policy.public)return handler(...args)
   if(policy.anyOf){
    if(!policy.anyOf.some(module=>allows(actor?.matrix,module,policy.action)))throw new TenantScopeError('Accès cartographique non autorisé par votre Matrice.')
   }else if(policy.platform||!policy.module&&!['/api/tenant/access','/api/tenant/activity'].includes(new URL(req.url).pathname))throw new TenantScopeError('Route sans autorisation Matrice explicite.')
   if(policy.module)await requireMatrix(actor,policy.module,policy.action)
   const response=await handler(...args)
   if(response instanceof Response){response.headers.set('Cache-Control','private, no-store');response.headers.append('Vary','Cookie')}
   return response
  }catch(error){if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403});throw error}
  })
 }) as T
}
