import { NextResponse } from 'next/server'
import { platformDb } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { logPlatformChange } from '@/lib/platform-onboarding'
import { serializeUser } from '@/lib/saas-server'
import { withPlatformSession } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'

export const PATCH = withPlatformSession(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params
  const actor = (await getSessionUser())!
  const body = await request.json().catch(() => null)
  if (typeof body?.active !== 'boolean') return NextResponse.json({ error: 'État du compte requis.' }, { status: 400 })
  return platformDb.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id }, include: { tenant: { select: { id: true, slug: true } }, matrixMembership: { select: { isOwner: true } } } })
    if (!user) return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 })
    if (!user.tenant || user.role === 'SUPER_ADMIN' || user.matrixMembership?.isOwner || (body.active && !user.passwordHash)) {
      return NextResponse.json({ error: 'Le compte racine, le garant et les invitations suivent des parcours dédiés.' }, { status: 403 })
    }
    if (user.active === body.active) return NextResponse.json({ user: serializeUser(user) })
    const changed = await tx.user.updateMany({ where: { id, active: user.active }, data: { active: body.active } })
    if (!changed.count) return NextResponse.json({ error: 'Le compte a changé. Actualisez la liste.' }, { status: 409 })
    await logPlatformChange(tx, actor, user.tenant, body.active ? 'ENABLE' : 'DISABLE', 'USER', id,
      { active: user.active }, { active: body.active }, `Compte ${body.active ? 'réactivé' : 'suspendu'} : ${user.name}.`)
    return NextResponse.json({ user: serializeUser({ ...user, active: body.active }) })
  })
})
