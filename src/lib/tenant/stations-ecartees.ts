import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { invalidateSocle } from './socle-cache'

/**
 * Stations écartées (décision de l'utilisateur, 23/12/2026) : litige, station non visible, changement d'enseigne à vérifier…
 * La fiche reste en base, avec son motif et sa date, mais aucune carte, liste, statistique ni calcul ne la lit.
 * Le filtre est posé une seule fois, sur le client Prisma de la plateforme : toutes les lectures de listes passent par là.
 *   - une lecture qui nomme `ecarteeLe` dans son filtre est respectée (console, scripts) ;
 *   - une lecture par identifiant (findUnique) reste possible : historique, réintégration ;
 *   - les comptes liés à une enseigne (`_count`) ne passent pas par ce filtre : utiliser STATIONS_RETENUES.
 */
const LECTURES = new Set(['findMany', 'findFirst', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy'])
export const STATIONS_RETENUES = { where: { ecarteeLe: null } } as const

export function filtreStations<T extends { where?: Record<string, unknown> } | undefined>(operation: string, args: T): T {
  if (!LECTURES.has(operation) || (args?.where && 'ecarteeLe' in args.where)) return args
  return { ...args, where: args?.where ? { AND: [args.where, { ecarteeLe: null }] } : { ecarteeLe: null } } as unknown as T
}

export function sansStationsEcartees(client: PrismaClient): PrismaClient {
  return client.$extends({ name: 'black-baril-stations-ecartees', query: { station: {
    async $allOperations({ operation, args, query }) { return query(filtreStations(operation, args as never)) },
  } } }) as unknown as PrismaClient
}

export class StationEcarteeError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

const code = z.string().trim().min(3).max(60)
export const ecarterInput = z.object({ code, motif: z.string().trim().min(5, 'Précisez le motif.').max(300) }).strict()
export const reintegrerInput = z.object({ code }).strict()

export async function listerStationsEcartees(client: PrismaClient) {
  const rows = await client.station.findMany({
    where: { ecarteeLe: { not: null } }, orderBy: [{ brand: { name: 'asc' } }, { name: 'asc' }],
    select: { id: true, code: true, name: true, address: true, status: true, governorateCode: true, delegationCode: true, gouvernorat: true, delegation: true, lat: true, lng: true, ecarteeLe: true, ecarteeMotif: true, brand: { select: { name: true } } },
  })
  return rows.map(({ brand, ...r }) => ({ ...r, brand: brand?.name ?? null }))
}
export type StationEcartee = Awaited<ReturnType<typeof listerStationsEcartees>>[number]

/** Écarte (motif) ou réintègre (motif nul) une station du socle, avec sa trace dans l'historique et le journal. */
export async function changerEcart(client: PrismaClient, actor: { name: string; email: string }, codeStation: string, motif: string | null) {
  await client.$transaction(async (tx: Prisma.TransactionClient) => {
    const s = await tx.station.findUnique({ where: { code: codeStation }, select: { id: true, name: true, ecarteeLe: true, ecarteeMotif: true } })
    if (!s) throw new StationEcarteeError('Station introuvable dans le référentiel. Vérifiez le code.', 404)
    if (!motif && !s.ecarteeLe) throw new StationEcarteeError('Cette station n’est pas écartée.', 409)
    if (motif && s.ecarteeLe) throw new StationEcarteeError('Cette station est déjà écartée.', 409)
    await tx.station.update({ where: { id: s.id }, data: motif ? { ecarteeLe: new Date(), ecarteeMotif: motif } : { ecarteeLe: null, ecarteeMotif: null } })
    // Source « Console » : une enseigne ne lit que les lignes « Plateforme », et un motif peut être sensible (litige).
    await tx.stationHistory.create({ data: { stationId: s.id, field: 'ecartee', oldValue: s.ecarteeMotif ?? '—', newValue: motif ?? 'Réintégrée', author: actor.name, source: 'Console' } })
    await tx.auditEvent.create({ data: { kind: 'SYSTEME', actor: actor.email, message: `Station ${motif ? 'écartée' : 'réintégrée'} · ${codeStation} ${s.name}${motif ? ` · ${motif}` : ''}` } })
  })
  invalidateSocle()
}
