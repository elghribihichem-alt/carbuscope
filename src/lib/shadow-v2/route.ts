import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { ShadowError, shadowActor, type ShadowActor } from './server'

type Context = { params: Promise<{ id?: string }> }
export function shadowRoute(handler: (request: Request, actor: ShadowActor, id: string) => Promise<unknown>) {
  return withMatrix(withTenantErrors(async (request: Request, context?: Context) => {
    try {
      const actor = await shadowActor(await getSessionUser(), request)
      const id = (await context?.params)?.id ?? ''
      const data = await handler(request, actor, id)
      return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' } })
    } catch (error) {
      if (error instanceof ShadowError) return NextResponse.json({ error: error.message }, { status: error.status })
      if (error instanceof ZodError) return NextResponse.json({ error: error.issues[0]?.message ?? 'Données invalides.' }, { status: 400 })
      if (error instanceof SyntaxError) return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 })
      throw error
    }
  }))
}
