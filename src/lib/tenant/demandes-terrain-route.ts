import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { SCHEMAS } from '@/lib/demandes-terrain'
import type { ObjectifPoint } from '@/lib/fiche-point-types'
import { CatalogConflictError } from './catalog'
import { creerDemande, DemandeInputError, espaceDemandes, modifierDemande, supprimerDemande } from './demandes-terrain'

const invalide = (error: z.ZodError) => NextResponse.json({ error: error.issues[0]?.message ?? 'Saisie invalide.' }, { status: 400 })
const cible = z.object({ numero: z.string().max(40), version: z.coerce.number().int().min(1) })
async function repondre(action: () => Promise<string | void>, status = 200) {
  try {
    const numero = await action()
    return NextResponse.json({ ok: true, ...(numero ? { numero } : {}) }, { status })
  } catch (error) {
    if (error instanceof CatalogConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof DemandeInputError) return NextResponse.json({ error: error.message }, { status: 422 })
    throw error
  }
}
/** Dossiers de station ou de hub. La route garde ses protections (`withMatrix`) : ici, seulement la lecture de la demande et la réponse. */
export const routesDemandes = (objet: ObjectifPoint) => ({
  lire: async () => NextResponse.json(await espaceDemandes(objet, await getSessionUser()), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } }),
  creer: async (request: Request) => { const lu = SCHEMAS[objet].dossier.safeParse(await request.json().catch(() => null)); return lu.success ? repondre(async () => creerDemande(objet, await getSessionUser(), lu.data), 201) : invalide(lu.error) },
  modifier: async (request: Request) => { const lu = SCHEMAS[objet].modification.safeParse(await request.json().catch(() => null)); return lu.success ? repondre(async () => modifierDemande(objet, await getSessionUser(), lu.data.numero, lu.data.version, lu.data.operation)) : invalide(lu.error) },
  supprimer: async (request: Request) => { const lu = cible.safeParse(Object.fromEntries(new URL(request.url).searchParams)); return lu.success ? repondre(async () => supprimerDemande(objet, await getSessionUser(), lu.data.numero, lu.data.version)) : invalide(lu.error) },
})
