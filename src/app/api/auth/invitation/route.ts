import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { hashPassword, tooManyLoginAttempts } from '@/lib/auth'
import { platformDb } from '@/lib/db'
import { acceptOwnerInvitation, PlatformSetupError } from '@/lib/platform-onboarding'

const input = z.object({
  token: z.string().regex(/^[a-z0-9]{6,64}\.[A-Za-z0-9_-]{43}$/i),
  password: z.string().min(12).max(72).refine(value => new TextEncoder().encode(value).length <= 72),
}).strict()

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (tooManyLoginAttempts('invite:' + ip)) return NextResponse.json({ error: 'Trop de tentatives. Réessayez plus tard.' }, { status: 429 })
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Vérifiez votre invitation et choisissez un mot de passe de 12 caractères minimum (72 octets maximum).' }, { status: 400 })
  try {
    await acceptOwnerInvitation(platformDb, parsed.data.token, () => hashPassword(parsed.data.password))
  } catch (error) {
    if (error instanceof PlatformSetupError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
