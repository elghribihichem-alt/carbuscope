import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { PlatformSetupError, provisionTenant, reissueOwnerInvitation } from '@/lib/platform-onboarding'
import { withPlatformSession } from '@/lib/tenant/route-errors'

export const dynamic = 'force-dynamic'
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(2).max(45)
const name = z.string().trim().min(2).max(120)
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), slug, brandName: name, color: z.string().regex(/^#[0-9a-f]{6}$/i), plan: z.string().trim().min(1).max(40), ownerName: name, ownerEmail: z.string().trim().toLowerCase().pipe(z.email().max(254)) }).strict(),
  z.object({ action: z.literal('reissue'), slug }).strict(),
])

export const POST = withPlatformSession(async (request: Request) => {
  const actor = (await getSessionUser())!
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Vérifiez la référence, le plan et les informations du compte garant.' }, { status: 400 })
  try {
    const data = parsed.data.action === 'create' ? await provisionTenant(platformDb, actor, parsed.data)
      : { brandSlug: parsed.data.slug, invitation: await reissueOwnerInvitation(platformDb, actor, parsed.data.slug) }
    return NextResponse.json(data, { status: parsed.data.action === 'create' ? 201 : 200, headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof PlatformSetupError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
})
