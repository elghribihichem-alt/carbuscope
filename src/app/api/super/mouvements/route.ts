import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { decisionSchema } from '@/lib/mouvements'
import { propositionsRecues, trancherMouvement } from '@/lib/tenant/mouvements'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withPlatformSession } from '@/lib/tenant/route-errors'

/** Console : mouvements que les enseignes proposent pour le référentiel commun. */
export const dynamic = 'force-dynamic'
export const GET = withPlatformSession(async () => NextResponse.json({ propositions: await propositionsRecues() }, sansCache))
export const PUT = withPlatformSession(async (request: Request) => {
  const lu = decisionSchema.safeParse(await corps(request))
  return lu.success ? repondre(async () => trancherMouvement((await getSessionUser())!, lu.data)) : invalide(lu.error)
})
