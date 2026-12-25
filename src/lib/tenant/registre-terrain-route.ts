import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { decisionSchema, SCHEMAS, type Registre } from '@/lib/registre-terrain'
import { CatalogConflictError } from './catalog'
import { canWritePlatform } from './platform-write-policy'
import { ajouterAuSocle, ajouterPoints, espacePoints, espaceSocle, modifierPoint, modifierSocle, PointInputError, supprimerDuSocle, supprimerPoint, trancherProposition } from './registre-terrain'

const sansCache = { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } }
const invalide = (error: z.ZodError) => NextResponse.json({ error: error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
const cible = z.object({ id: z.string().min(1).max(60), version: z.coerce.number().int().min(1) })
const corps = (request: Request) => request.json().catch(() => null), adresse = (request: Request) => Object.fromEntries(new URL(request.url).searchParams)
async function repondre(action: () => Promise<unknown>, status = 200) {
  try { return NextResponse.json({ ok: true, resultat: await action() ?? null }, { status }) }
  catch (error) {
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof PointInputError) return NextResponse.json({ error: error.message }, { status: 422 })
    throw error
  }
}

/** Espace enseigne. La route garde ses protections (`withMatrix`) : ici, seulement la lecture de la demande et la réponse. */
export const routesEnseigne = (registre: Registre) => ({
  lire: async () => NextResponse.json(await espacePoints(registre, await getSessionUser()), sansCache),
  ajouter: async (request: Request) => { const lu = SCHEMAS[registre].ajout.safeParse(await corps(request)); return lu.success ? repondre(async () => ajouterPoints(registre, await getSessionUser(), lu.data.points), 201) : invalide(lu.error) },
  modifier: async (request: Request) => { const lu = SCHEMAS[registre].modification.safeParse(await corps(request)); return lu.success ? repondre(async () => modifierPoint(registre, await getSessionUser(), lu.data.id, lu.data.version, lu.data.operation)) : invalide(lu.error) },
  supprimer: async (request: Request) => { const lu = cible.safeParse(adresse(request)); return lu.success ? repondre(async () => supprimerPoint(registre, await getSessionUser(), lu.data.id, lu.data.version)) : invalide(lu.error) },
})
/** Console : socle commun, et réponses aux propositions des enseignes. La route garde ses protections (`withPlatformSession`). */
export const routesConsole = (registre: Registre) => ({
  lire: async (request: Request) => { const actor = (await getSessionUser())!; return NextResponse.json(await espaceSocle(registre, actor, canWritePlatform(actor.platformMfa, request.url)), sansCache) },
  ajouter: async (request: Request) => { const lu = SCHEMAS[registre].ajout.safeParse(await corps(request)); return lu.success ? repondre(async () => ajouterAuSocle(registre, (await getSessionUser())!, lu.data.points), 201) : invalide(lu.error) },
  modifier: async (request: Request) => { const lu = SCHEMAS[registre].modification.safeParse(await corps(request)); return lu.success ? repondre(async () => modifierSocle(registre, (await getSessionUser())!, lu.data.id, lu.data.version, lu.data.operation)) : invalide(lu.error) },
  trancher: async (request: Request) => { const lu = decisionSchema.safeParse(await corps(request)); return lu.success ? repondre(async () => trancherProposition(registre, (await getSessionUser())!, lu.data.id, lu.data.version, lu.data.accepter)) : invalide(lu.error) },
  supprimer: async (request: Request) => { const lu = cible.safeParse(adresse(request)); return lu.success ? repondre(async () => supprimerDuSocle(registre, (await getSessionUser())!, lu.data.id, lu.data.version)) : invalide(lu.error) },
})
