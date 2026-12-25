import { NextResponse } from 'next/server'
import { correctionSchema } from '@/lib/affichage'
import { getSessionUser } from '@/lib/auth'
import { corrigerPanneau, socleAffichage } from '@/lib/tenant/affichage'
import { canWritePlatform } from '@/lib/tenant/platform-write-policy'
import { corps, invalide, repondre, sansCache } from '@/lib/tenant/reponses'
import { withPlatformSession } from '@/lib/tenant/route-errors'

/** Console : panneaux communs, livrés par la régie et complétés ici. */
export const dynamic = 'force-dynamic'
export const GET = withPlatformSession(async (request: Request) => { const actor = (await getSessionUser())!; return NextResponse.json(await socleAffichage(actor, canWritePlatform(actor.platformMfa, request.url)), sansCache) })
export const PUT = withPlatformSession(async (request: Request) => {
  const lu = correctionSchema.safeParse(await corps(request))
  return lu.success ? repondre(async () => corrigerPanneau((await getSessionUser())!, lu.data)) : invalide(lu.error)
})
