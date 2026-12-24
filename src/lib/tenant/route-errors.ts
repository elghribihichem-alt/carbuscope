import {NextResponse} from 'next/server'
import {TenantScopeError} from './prisma-scope'
import {canWritePlatform} from './platform-write-policy'
import {LieuInconnuError,reponseLieuInconnu} from '@/lib/territoire/rattacher'

export function withTenantErrors<T extends (...args:any[])=>Promise<any>>(handler:T):T {
  return (async(...args:Parameters<T>)=>{
    try{return await handler(...args)}catch(error){
      if(error instanceof TenantScopeError)return NextResponse.json({error:error.message},{status:403})
      if(error instanceof LieuInconnuError)return NextResponse.json(reponseLieuInconnu(error),{status:400})
      const code=error&&typeof error==='object'&&'code' in error?error.code:null
      if(code==='P2025')return NextResponse.json({error:'Ressource introuvable dans votre espace.'},{status:404})
      if(code==='P2002')return NextResponse.json({error:'Cette référence existe déjà ; choisissez une autre référence.'},{status:409})
      throw error
    }
  }) as T
}

export function withPlatformSession<T extends (...args:any[])=>Promise<any>>(handler:T):T{
 return withTenantErrors((async(...args:Parameters<T>)=>{
  const {getSessionUser}=await import('@/lib/auth')
  const actor=await getSessionUser()
  if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
  if(actor.role!=='SUPER_ADMIN')return NextResponse.json({error:'Espace réservé à la plateforme BLACK BARIL.'},{status:403})
  const request = args[0] as Request | undefined
  if (request && request.method !== 'GET' && request.method !== 'HEAD' && !canWritePlatform(actor.platformMfa, request.url)) {
    return NextResponse.json({error:'Activez la 2FA, puis reconnectez-vous pour modifier la plateforme.'},{status:403})
  }
  return handler(...args)
 }) as T)
}
