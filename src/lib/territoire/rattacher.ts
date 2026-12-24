/**
 * Rattachement d'une ligne au référentiel territorial (lot R4a) : la règle de R3, appliquée à chaque écriture.
 *   lieuParPosition(lat, lng)   code de la délégation qui contient le point, sinon la plus proche à moins de 2 km
 *   codesLieu(entree, options)  { governorateCode, delegationCode } : LA POSITION FAIT FOI quand elle rattache le point,
 *                               sinon le nom (variantes de la plateforme et noms choisis par l'enseigne).
 * Un nom que le référentiel ne reconnaît pas est REFUSÉ (décision du 19/12) : LieuInconnuError porte les candidats.
 */
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { reconnaitreLieu, referentielTerritorial, nomsEnseigne } from './referentiel'

const PROCHE_M = 2000

export class LieuInconnuError extends Error {
  readonly status = 400
  constructor(message: string, readonly champ: 'gouvernorat' | 'delegation', readonly candidats: string[] = []) { super(message) }
}

export async function lieuParPosition(lat: number | null | undefined, lng: number | null | undefined): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const [r] = await platformDb.$queryRaw<{ code: string; m: number }[]>(Prisma.sql`
    WITH p AS (SELECT ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326) AS g), ds AS (SELECT id FROM "AdministrativeDataset" WHERE active LIMIT 1)
    SELECT a.code, CASE WHEN ST_Contains(a.geometry, p.g) THEN 0 ELSE ST_Distance(a.geometry::geography, p.g::geography) END AS m
    FROM p, ds, "AdministrativeArea" a
    WHERE a."datasetId" = ds.id AND a.level = 'delegation' AND ST_DWithin(a.geometry, p.g, 0.03)
    ORDER BY m, a.code LIMIT 1`)
  return r && r.m <= PROCHE_M ? r.code : null
}

export type CodesLieu = { governorateCode: string; delegationCode: string | null; methode: 'position' | 'nom' }
type Entree = { gouvernorat?: string | null; delegation?: string | null; governorateCode?: string | null; delegationCode?: string | null; lat?: number | null; lng?: number | null }
type Options = { tenantId?: string | null; delegation?: 'requise' | 'facultative' | 'aucune' }

async function nomsCandidats(codes: string[], tenantId?: string | null) {
  const noms = (await nomsEnseigne(tenantId ?? null)).noms
  return codes.map(c => noms.get(c) ?? c)
}

/** Codes d'une ligne. `delegation: 'aucune'` pour les tables qui n'ont qu'un gouvernorat. */
export async function codesLieu(e: Entree, { tenantId = null, delegation = 'requise' }: Options = {}): Promise<CodesLieu> {
  const ref = await referentielTerritorial()
  const parPosition = await lieuParPosition(e.lat, e.lng)
  if (parPosition) {
    const g = ref.parCode.get(parPosition)?.parentCode
    if (g) return { governorateCode: g, delegationCode: delegation === 'aucune' ? null : parPosition, methode: 'position' }
  }
  // Codes envoyés par une liste de choix (ChoixLieu) : vérifiés contre le référentiel, jamais pris sur parole.
  if (e.governorateCode) {
    const lg = ref.parCode.get(e.governorateCode)
    if (lg?.niveau !== 'GOUVERNORAT') throw new LieuInconnuError('Gouvernorat inconnu du référentiel.', 'gouvernorat')
    if (delegation === 'aucune') return { governorateCode: lg.code, delegationCode: null, methode: 'nom' }
    if (!e.delegationCode) {
      if (delegation === 'facultative') return { governorateCode: lg.code, delegationCode: null, methode: 'nom' }
      throw new LieuInconnuError('Délégation requise.', 'delegation')
    }
    const ld = ref.parCode.get(e.delegationCode)
    if (ld?.niveau !== 'DELEGATION' || ld.parentCode !== lg.code) throw new LieuInconnuError('Cette délégation n’appartient pas au gouvernorat choisi.', 'delegation')
    return { governorateCode: lg.code, delegationCode: ld.code, methode: 'nom' }
  }
  const g = await reconnaitreLieu(e.gouvernorat, { niveau: 'GOUVERNORAT', tenantId })
  if (g.code === null) throw new LieuInconnuError(e.gouvernorat?.trim() ? `Gouvernorat « ${e.gouvernorat.trim()} » inconnu du référentiel.` : 'Gouvernorat requis.', 'gouvernorat', await nomsCandidats(g.candidats, tenantId))
  if (delegation === 'aucune') return { governorateCode: g.code, delegationCode: null, methode: 'nom' }
  if (!e.delegation?.trim()) {
    if (delegation === 'facultative') return { governorateCode: g.code, delegationCode: null, methode: 'nom' }
    throw new LieuInconnuError('Délégation requise.', 'delegation')
  }
  const d = await reconnaitreLieu(e.delegation, { niveau: 'DELEGATION', parentCode: g.code, tenantId })
  if (d.code === null) throw new LieuInconnuError(`Délégation « ${e.delegation.trim()} » inconnue dans ce gouvernorat.`, 'delegation', await nomsCandidats(d.candidats, tenantId))
  return { governorateCode: g.code, delegationCode: d.code, methode: 'nom' }
}

/**
 * Lieu actuel d'une ligne, sous une écriture que le référentiel reconnaît : on part des CODES, pas des anciennes
 * colonnes (« Gabès Ville » pour une station de Skhira). Sert à compléter une modification partielle.
 */
export async function lieuActuel(r: { gouvernorat: string; delegation?: string | null; governorateCode?: string | null; delegationCode?: string | null }) {
  const { parCode } = await referentielTerritorial()
  return {
    gouvernorat: (r.governorateCode && parCode.get(r.governorateCode)?.nomDefaut) || r.gouvernorat,
    delegation: r.governorateCode ? (r.delegationCode && parCode.get(r.delegationCode)?.nomDefaut) || null : r.delegation ?? null,
  }
}

/** Réponse 400 commune : message et candidats éventuels. */
export function reponseLieuInconnu(e: LieuInconnuError) {
  return { error: e.candidats.length ? `${e.message} Vouliez-vous dire : ${e.candidats.join(', ')} ?` : e.message, champ: e.champ, candidats: e.candidats }
}
