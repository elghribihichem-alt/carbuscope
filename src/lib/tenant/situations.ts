import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { SessionUser } from '@/lib/types'
import { libelleSituation, lireReperes, lireSituation, REPERES, reperesSchema, SITUATIONS, situationSchema } from '@/lib/situation'
import { invalidateSocle } from './socle-cache'

/** Situation des stations : confirmation par la plateforme, signalement d'erreur par les enseignes. */
export const SIGNALEMENT = 'SITUATION_SIGNALEE'
export const TAILLE_PAGE = 50
export class SituationError extends Error { constructor(message: string, readonly status: number) { super(message) } }

export const VUES = ['a-confirmer', 'signalees', 'confirmees', 'a-etablir'] as const
export const listeInput = z.object({
  vue: z.enum(VUES).default('a-confirmer'), confiance: z.enum(['FORTE', 'MOYENNE', 'FAIBLE']).optional(), situation: situationSchema.optional(),
  marque: z.string().min(1).max(60).optional(), q: z.string().trim().max(120).default(''), page: z.coerce.number().int().min(1).max(1000).default(1),
}).strict()
const code = z.string().trim().min(3).max(60)
export const confirmerInput = z.object({
  decisions: z.array(z.object({ code, situation: situationSchema, reperes: reperesSchema }).strict()).min(1).max(TAILLE_PAGE)
    .refine(d => new Set(d.map(x => x.code)).size === d.length, 'Une station figure deux fois.'),
}).strict()
export const signalerInput = z.object({ situation: situationSchema, note: z.string().trim().max(300).default('') }).strict()
type Signalement = { situation: string; note: string; auteur: string; le: string; etat: 'OUVERT' | 'TRAITE' }

const signalementsOuverts = (client: PrismaClient | Prisma.TransactionClient, where: Prisma.TenantCatalogValueWhereInput = {}) =>
  client.tenantCatalogValue.findMany({ where: { ...where, entityType: SIGNALEMENT, values: { path: ['etat'], equals: 'OUVERT' } }, select: { tenantId: true, entityId: true, values: true } })

export async function listerSituations(client: PrismaClient, input: z.infer<typeof listeInput>) {
  const ouverts = await signalementsOuverts(client), signalees = [...new Set(ouverts.map(o => o.entityId))]
  const vues: Record<(typeof VUES)[number], Prisma.StationWhereInput> = {
    'a-confirmer': { situationEtat: 'PROPOSEE' }, signalees: { id: { in: signalees } }, confirmees: { situationEtat: 'CONFIRMEE' }, 'a-etablir': { situation: null },
  }
  const where: Prisma.StationWhereInput = {
    ...vues[input.vue], ...(input.situation ? { situation: input.situation } : {}), ...(input.marque ? { brand: { slug: input.marque } } : {}),
    ...(input.confiance && input.vue === 'a-confirmer' ? { situationConfiance: input.confiance } : {}),
    ...(input.q ? { OR: (['name', 'code', 'address'] as const).map(champ => ({ [champ]: { contains: input.q, mode: 'insensitive' as const } })) } : {}),
  }
  const [total, confiances, marques, enseignes, ...compte] = await Promise.all([
    client.station.count({ where }),
    client.station.groupBy({ by: ['situationConfiance'], where: { situationEtat: 'PROPOSEE' }, _count: { _all: true } }),
    client.brand.findMany({ where: { isIndependents: false }, select: { slug: true, name: true }, orderBy: { name: 'asc' } }),
    client.brand.findMany({ where: { id: { in: [...new Set(ouverts.map(o => o.tenantId))] } }, select: { id: true, name: true } }),
    ...VUES.map(v => client.station.count({ where: vues[v] })),
  ])
  const pages = Math.max(1, Math.ceil(total / TAILLE_PAGE)), page = Math.min(input.page, pages)
  const rows = await client.station.findMany({
    where, orderBy: [{ governorateCode: 'asc' }, { name: 'asc' }, { code: 'asc' }], skip: (page - 1) * TAILLE_PAGE, take: TAILLE_PAGE,
    select: { id: true, code: true, name: true, address: true, lat: true, lng: true, gouvernorat: true, delegation: true, governorateCode: true, delegationCode: true, situation: true, situationEtat: true, situationConfiance: true, situationRaison: true, reperes: true, brand: { select: { name: true } } },
  })
  const nomEnseigne = new Map(enseignes.map(e => [e.id, e.name]))
  return {
    page, pages, total, marques,
    comptes: Object.fromEntries(VUES.map((v, i) => [v, compte[i]])) as Record<(typeof VUES)[number], number>,
    confiances: Object.fromEntries(confiances.map(c => [c.situationConfiance ?? '', c._count._all])) as Record<string, number>,
    stations: rows.map(({ brand, reperes, ...s }) => ({
      ...s, brand: brand?.name ?? null, situation: lireSituation(s), reperes: lireReperes(reperes),
      signalements: ouverts.filter(o => o.entityId === s.id).map(o => ({ ...(o.values as unknown as Signalement), enseigne: nomEnseigne.get(o.tenantId) ?? 'Enseigne' })),
    })),
  }
}
export type PageSituations = Awaited<ReturnType<typeof listerSituations>>

/** Confirme (ou corrige) la situation d'une ou plusieurs stations, d'un seul bloc, avec sa trace. Ferme les signalements ouverts. */
export async function confirmerSituations(client: PrismaClient, actor: { name: string; email: string }, decisions: z.infer<typeof confirmerInput>['decisions']) {
  const corrigees = await client.$transaction(async (tx: Prisma.TransactionClient) => {
    const stations = await tx.station.findMany({ where: { code: { in: decisions.map(d => d.code) } }, select: { id: true, code: true, situation: true, situationEtat: true, reperes: true } })
    const parCode = new Map(stations.map(s => [s.code, s])), absentes = decisions.filter(d => !parCode.has(d.code))
    if (absentes.length) throw new SituationError(`Station introuvable : ${absentes.map(d => d.code).join(', ')}. Actualisez la liste.`, 404)
    let changees = 0
    const texte = (s: Parameters<typeof libelleSituation>[0], reperes: string[]) => [libelleSituation(s), ...reperes.map(r => REPERES[r as keyof typeof REPERES])].join(' · ')
    for (const d of decisions) {
      const s = parCode.get(d.code)!, apres = { situation: d.situation, situationEtat: 'CONFIRMEE' }
      const avant = texte(s, lireReperes(s.reperes)), nouveau = texte(apres, d.reperes)
      if (s.situation !== d.situation) changees++
      await tx.station.update({ where: { id: s.id }, data: { ...apres, reperes: d.reperes } })
      if (avant !== nouveau) await tx.stationHistory.create({ data: { stationId: s.id, field: 'situation', oldValue: avant, newValue: nouveau, author: actor.name, source: 'Plateforme' } })
    }
    for (const o of await signalementsOuverts(tx, { entityId: { in: stations.map(s => s.id) } }))
      await tx.tenantCatalogValue.update({ where: { tenantId_entityType_entityId: { tenantId: o.tenantId, entityType: SIGNALEMENT, entityId: o.entityId } }, data: { values: { ...(o.values as unknown as Signalement), etat: 'TRAITE' }, version: { increment: 1 } } })
    await tx.auditEvent.create({ data: { kind: 'SYSTEME', actor: actor.email, message: `Situation confirmée · ${decisions.length} station(s), dont ${changees} corrigée(s) · ${decisions.slice(0, 5).map(d => `${d.code} ${SITUATIONS[d.situation].libelle}`).join(' ; ')}${decisions.length > 5 ? '…' : ''}` } })
    return changees
  }, { timeout: 30_000 })
  invalidateSocle()
  return { confirmees: decisions.length, corrigees }
}

/** Signalement d'une enseigne : ne change rien au référentiel, la plateforme tranche. */
export async function signalerSituation(client: PrismaClient, actor: SessionUser & { tenantId: string }, stationId: string, input: z.infer<typeof signalerInput>) {
  const s = await client.station.findUnique({ where: { id: stationId }, select: { id: true, situation: true } })
  if (!s) throw new SituationError('Cette station n’appartient pas au référentiel commun.', 404)
  if (s.situation === input.situation) throw new SituationError('C’est déjà la situation enregistrée. Choisissez celle que vous constatez.', 400)
  const key = { tenantId: actor.tenantId, entityType: SIGNALEMENT, entityId: s.id }
  const values: Signalement = { situation: input.situation, note: input.note, auteur: actor.name, le: new Date().toISOString(), etat: 'OUVERT' }
  await client.$transaction(async (tx: Prisma.TransactionClient) => {
    const avant = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    await tx.tenantCatalogValue.upsert({ where: { tenantId_entityType_entityId: key }, create: { ...key, kind: 'PRIVATE', values }, update: { values, version: { increment: 1 } } })
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: SIGNALEMENT, entityId: s.id, action: 'SIGNALER', before: (avant?.values ?? {}) as Prisma.InputJsonValue, after: values } })
  })
}
