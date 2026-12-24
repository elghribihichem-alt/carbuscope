/**
 * Journal d'état des stations — écriture et lecture.
 *
 * Deux portées, une seule table (StationEvent) :
 *   - SOCLE : le super-administrateur établit l'état dans le référentiel commun.
 *     Le statut de la station est modifié pour tous les tenants (patchSharedStation),
 *     et pour un changement d'enseigne la station passe à sa nouvelle enseigne.
 *   - TENANT : un tenant établit l'état dans son périmètre. Le statut est écrit en
 *     personnalisation privée (customizeStation) ; le socle n'est pas touché.
 *
 * Le journal ne s'efface pas et ne se corrige pas : une erreur se rattrape par un
 * nouvel événement. Un trigger SQL refuse toute mise à jour d'une ligne.
 * Lecture : le socle + les événements du tenant connecté, jamais ceux d'un autre.
 */
import { z } from 'zod'
import { platformDb } from '@/lib/db'
import type { SessionUser, StationDTO } from '@/lib/types'
import { serializeStation } from '@/lib/serialize'
import { customizeStation, loadTenantStations } from './stations'
import { patchSharedStation } from '@/lib/shared-station-edit'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import { TenantScopeError } from './prisma-scope'

export const ETATS_EVENEMENT = ['ACTIVE', 'CLOSED', 'RENOVATION', 'BRAND_CHANGE'] as const
export const SOURCES_EVENEMENT = { TERRAIN: 'Constat terrain', APPEL: 'Appel ou contact', MISSION: 'Mission terrain', DOCUMENT: 'Document', AUTRE: 'Autre' } as const

export const evenementInput = z.object({
  status: z.enum(ETATS_EVENEMENT),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.enum(Object.keys(SOURCES_EVENEMENT) as [keyof typeof SOURCES_EVENEMENT, ...(keyof typeof SOURCES_EVENEMENT)[]]),
  note: z.string().trim().max(500).default(''),
  newBrandSlug: z.string().max(40).optional(),
}).strict()

export type EvenementStation = {
  id: string; portee: 'SOCLE' | 'TENANT'; previousStatus: string; status: string
  previousBrand: string | null; newBrand: string | null
  occurredOn: string; source: string; note: string; actorName: string; createdAt: string
}

export class EvenementError extends Error { constructor(message: string, public status = 400) { super(message) } }

function dateValide(texte: string): Date {
  const d = new Date(`${texte}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) throw new EvenementError('Date invalide.')
  const demain = new Date(); demain.setUTCDate(demain.getUTCDate() + 1)
  if (d > demain) throw new EvenementError('La date de l’événement ne peut pas être dans le futur.')
  if (d < new Date('2000-01-01T00:00:00Z')) throw new EvenementError('Date trop ancienne.')
  return d
}

/** Lecture du journal d'une station : socle + tenant connecté, du plus récent au plus ancien. */
export async function lireJournal(actor: SessionUser, stationId: string): Promise<EvenementStation[]> {
  if (actor.role !== 'SUPER_ADMIN' && !(await loadTenantStations(actor)).some(s => s.id === stationId)) throw new TenantScopeError('Station hors de votre périmètre.')
  const rows = await platformDb.stationEvent.findMany({
    where: { stationId, OR: [{ tenantId: null }, ...(actor.tenantId && actor.role !== 'SUPER_ADMIN' ? [{ tenantId: actor.tenantId }] : [])] },
    orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }], take: 50,
  })
  const marques = await platformDb.brand.findMany({ where: { id: { in: rows.flatMap(r => [r.previousBrandId, r.newBrandId]).filter((v): v is string => Boolean(v)) } }, select: { id: true, name: true } })
  const nom = (id: string | null) => id ? marques.find(m => m.id === id)?.name ?? null : null
  return rows.map(r => ({ id: r.id, portee: r.tenantId ? 'TENANT' : 'SOCLE', previousStatus: r.previousStatus, status: r.status,
    previousBrand: nom(r.previousBrandId), newBrand: nom(r.newBrandId), occurredOn: r.occurredOn.toISOString().slice(0, 10),
    source: r.source, note: r.note, actorName: r.actorName, createdAt: r.createdAt.toISOString() }))
}

/** Enregistre un événement et applique l'état correspondant. Renvoie la station telle que l'acteur la voit désormais. */
export async function enregistrerEvenement(actor: SessionUser, stationId: string, raw: unknown): Promise<StationDTO> {
  const input = evenementInput.parse(raw)
  const occurredOn = dateValide(input.occurredOn)
  let nouvelleMarque: { id: string; name: string } | null = null
  if (input.status === 'BRAND_CHANGE') {
    if (!input.newBrandSlug || !Object.hasOwn(NETWORK_BRANDS, input.newBrandSlug)) throw new EvenementError('Choisissez l’enseigne qui reprend la station.')
    nouvelleMarque = await platformDb.brand.findFirst({ where: { slug: input.newBrandSlug }, select: { id: true, name: true } })
    if (!nouvelleMarque) throw new EvenementError('Enseigne inconnue.')
  }

  if (actor.role === 'SUPER_ADMIN') {
    // SOCLE : statut commun modifié, événement écrit dans la même transaction.
    await platformDb.$transaction(async tx => {
      const avant = await tx.station.findUnique({ where: { id: stationId }, select: { status: true, brandId: true } })
      if (!avant) throw new EvenementError('Station introuvable.', 404)
      if (nouvelleMarque && nouvelleMarque.id === avant.brandId) throw new EvenementError('La station appartient déjà à cette enseigne.')
      if (nouvelleMarque) {
        // Changement d'enseigne dans le socle : la station passe à sa nouvelle enseigne et reste en service.
        await tx.station.update({ where: { id: stationId }, data: { brandId: nouvelleMarque.id, status: 'ACTIVE', lastVerified: occurredOn, verifiedBy: actor.name } })
        await tx.stationHistory.create({ data: { stationId, field: 'brand', oldValue: avant.brandId ?? '—', newValue: nouvelleMarque.id, author: actor.name, source: 'Plateforme' } })
      } else {
        await patchSharedStation(tx, stationId, { status: input.status }, actor.name)
        await tx.station.update({ where: { id: stationId }, data: { lastVerified: occurredOn, verifiedBy: actor.name } })
      }
      await tx.stationEvent.create({ data: { stationId, tenantId: null, previousStatus: avant.status, status: input.status,
        previousBrandId: nouvelleMarque ? avant.brandId : null, newBrandId: nouvelleMarque?.id ?? null,
        occurredOn, source: input.source, note: input.note, actorId: actor.id, actorName: actor.name } })
    })
    const ligne = (await loadTenantStations(actor)).find(s => s.id === stationId)
    if (!ligne) throw new EvenementError('Station introuvable après enregistrement.', 404)
    return serializeStation(ligne)
  }

  // TENANT : personnalisation privée, dans le périmètre.
  if (!actor.tenantId) throw new TenantScopeError('Un espace enseigne est requis.')
  const station = (await loadTenantStations(actor)).find(s => s.id === stationId)
  if (!station) throw new TenantScopeError('Station hors de votre périmètre.')
  // Ordre : l'état est d'abord appliqué dans l'espace du tenant, puis l'événement est ajouté.
  // Le journal reste append-only, y compris pour l'application (aucun droit de suppression).
  const precedent = serializeStation(station).status
  const resultat = await customizeStation(actor, stationId, { status: input.status })
  if (!resultat) throw new TenantScopeError('Station hors de votre périmètre.')
  await platformDb.stationEvent.create({ data: { stationId, tenantId: actor.tenantId, previousStatus: precedent, status: input.status,
    previousBrandId: nouvelleMarque ? station.brandId ?? null : null, newBrandId: nouvelleMarque?.id ?? null,
    occurredOn, source: input.source, note: input.note, actorId: actor.id, actorName: actor.name } })
  return resultat
}
