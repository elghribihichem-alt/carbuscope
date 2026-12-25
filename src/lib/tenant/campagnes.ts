import { randomUUID } from 'node:crypto'
import { campagneSchema, GRILLE_DEPART, grilleSchema, cleFace, type EspaceCampagnes, type Campagne, type SaisieCampagne, type SaisieGrille } from '@/lib/campagnes'
import type { SessionUser } from '@/lib/types'
import { acteurEnseigne, AffichageError, panneauxVisibles } from './affichage'
import { catalogValues, supprimerCatalogValue, writeCatalogValues, type Values } from './catalog'
import { requireMatrix } from './matrix'
import { TenantScopeError } from './prisma-scope'
import { effacerSuivi } from './depots-regie'

/** Campagnes et prix d'une enseigne : privés, jamais lus par la console. L'historique garde qui et quand, jamais les noms ni les prix. */
export const CAMPAGNE = 'AD_CAMPAIGN', PRIX = 'AD_PRICES'
const GRILLE = 'grille', HORS_HISTORIQUE = ['nom', 'message', 'budget', 'remises', 'faces', 'factures', 'defaut', 'lignes'] as const

/** Une campagne telle qu'elle est en base ; null si elle ne se lit plus. */
export function lireCampagne(c: { entityId: string; version: number; updatedAt: Date; values: unknown }): Campagne | null {
  const { auteur, ...reste } = c.values as Values, lu = campagneSchema.safeParse(reste).data
  return lu ? { ...lu, id: c.entityId, version: c.version, auteur: String(auteur ?? ''), modifieeLe: c.updatedAt.toISOString() } : null
}
export async function espaceCampagnes(actor: SessionUser | null): Promise<EspaceCampagnes> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media')
  const [campagnes, prix] = await Promise.all([catalogValues(actor, CAMPAGNE), catalogValues(actor, PRIX)]), g = prix.find(p => p.entityId === GRILLE), lue = grilleSchema.safeParse(g?.values).data
  return {
    grille: g && lue ? { ...lue, version: g.version } : { ...GRILLE_DEPART, version: g?.version ?? 0 },
    campagnes: campagnes.flatMap(c => lireCampagne(c) ?? []).sort((a, b) => b.modifieeLe.localeCompare(a.modifieeLe)),
  }
}
/** Une face ajoutée doit être visible de celui qui l'ajoute ; celles déjà retenues restent, même hors de son périmètre. */
async function verifier(actor: SessionUser & { tenantId: string }, data: SaisieCampagne, deja: SaisieCampagne['faces']) {
  const connues = new Set(deja.map(cleFace)), nouvelles = data.faces.filter(f => !connues.has(cleFace(f)))
  if (!nouvelles.length) return
  const visibles = new Set((await panneauxVisibles(actor)).flatMap(p => p.faces.map(f => cleFace({ panneauId: p.id, faceId: f.id }))))
  if (nouvelles.some(f => !visibles.has(cleFace(f)))) throw new AffichageError('Une face n’existe pas, ou est hors de votre périmètre.')
}
export async function creerCampagne(actor: SessionUser | null, data: SaisieCampagne): Promise<string> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'create')
  await verifier(actor, data, [])
  const id = randomUUID()
  await writeCatalogValues(actor, CAMPAGNE, id, { ...data, auteur: actor.name } as unknown as Values, {}, 'PRIVATE', 0, HORS_HISTORIQUE)
  return id
}
export async function modifierCampagne(actor: SessionUser | null, id: string, version: number, data: SaisieCampagne): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  const actuelle = (await espaceCampagnes(actor)).campagnes.find(c => c.id === id)
  if (!actuelle) throw new TenantScopeError('Campagne introuvable dans votre espace.')
  await verifier(actor, data, actuelle.faces)
  await writeCatalogValues(actor, CAMPAGNE, id, data as unknown as Values, {}, 'PRIVATE', version, HORS_HISTORIQUE)
}
export async function supprimerCampagne(actor: SessionUser | null, id: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'delete')
  await supprimerCatalogValue(actor, CAMPAGNE, id, version, {})
  await effacerSuivi(actor.tenantId, id)
}
export async function fixerPrix(actor: SessionUser | null, version: number, data: SaisieGrille): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'media', 'update')
  await writeCatalogValues(actor, PRIX, GRILLE, data as unknown as Values, {}, 'PRIVATE', version, HORS_HISTORIQUE)
}
