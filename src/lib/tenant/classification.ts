import { platformDb } from '@/lib/db'
import { administrativePopulation } from '@/lib/administrative-reference'
import { classer, GRILLE_DEPART, grilleSchema, impositionSchema, mesurer, type Grille, type Imposition, type Mesures, type StationClassification } from '@/lib/station-classification'
import type { SessionUser } from '@/lib/types'
import { objectValues } from './catalog'
import { requestCatalog } from './request-cache'
import { socle, SOCLE_POPULATION } from './socle-cache'

export const CLASSE_IMPOSEE = 'STATION_CLASSE'

/** Une grille d'avant le 24/12/2026 (quatre notes manuelles) ne se lit plus : la grille de départ s'applique. */
export async function lireGrille(actor: SessionUser | null): Promise<{ grille: Grille; version: number }> {
  const row = actor?.tenantId ? await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: 'CLASSIFICATION_CONFIG', entityId: 'default' } } }) : null
  const lue = grilleSchema.safeParse(row?.values)
  return { grille: lue.success ? lue.data : GRILLE_DEPART, version: row?.version ?? 0 }
}
export function lireImposition(values: unknown): Imposition | null {
  const v = objectValues(values), lue = impositionSchema.safeParse({ classe: v.classe, motif: v.motif })
  return lue.success ? { ...lue.data, par: String(v.par ?? ''), le: String(v.le ?? '') } : null
}

type Reglages = { grille: Grille; impositions: Map<string, Imposition>; populations: Record<string, number> }
export function reglagesClasses(actor: SessionUser | null): Promise<Reglages | null> {
  if (!actor?.tenantId) return Promise.resolve(null)
  const tenantId = actor.tenantId
  return requestCatalog(`classes:${tenantId}`, async () => {
    const [{ grille }, rows, { populations }] = await Promise.all([
      lireGrille(actor), platformDb.tenantCatalogValue.findMany({ where: { tenantId, entityType: CLASSE_IMPOSEE } }), socle(SOCLE_POPULATION, administrativePopulation),
    ])
    return { grille, populations, impositions: new Map(rows.flatMap(r => { const i = lireImposition(r.values); return i ? [[r.entityId, i] as const] : [] })) }
  })
}

/** Forme commune des lignes de station, avant sérialisation. */
type Ligne = Parameters<typeof mesurer>[0][number]
export type LigneStation = Omit<Ligne, 'services' | 'brandSlug'> & { brand: { slug: string } | null; services: { service: { slug: string } }[] }
export const mesuresDuReseau = (rows: LigneStation[], populations: Record<string, number>): Map<string, Mesures> =>
  mesurer(rows.map(r => ({ id: r.id, lat: r.lat, lng: r.lng, status: r.status, territoryCheck: r.territoryCheck, source: r.source, situation: r.situation, situationEtat: r.situationEtat, delegationCode: r.delegationCode,
    brandSlug: r.brand?.slug ?? null, services: r.services.map(s => s.service.slug) })), populations)

export function classerReseau(rows: LigneStation[], reglages: Reglages | null): Map<string, { classification: StationClassification | null; mesures: Mesures }> {
  if (!reglages) return new Map()
  return new Map([...mesuresDuReseau(rows, reglages.populations)].map(([id, mesures]) => [id, { mesures, classification: classer(mesures, reglages.grille, reglages.impositions.get(id)) }]))
}
