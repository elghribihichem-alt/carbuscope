import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import type { z } from 'zod'
import socle from '@/data/comptages-routiers.json'
import { platformDb } from '@/lib/db'
import { comptageStocke, type Comptage, type comptageEntree, type EspaceTrafic, type Point, type TraceRoute } from '@/lib/comptages-routiers'
import { CODES_GOUVERNORATS } from '@/lib/territoire/gouvernorats'
import { gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import type { SessionUser } from '@/lib/types'
import { catalogValues, CatalogConflictError, objectValues, writeCatalogValues } from './catalog'
import { requireMatrix } from './matrix'
import { allows, codesPerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'
import { stationsPourCarte } from './stations-carte'

export const COMPTAGE = 'TRAFFIC_COUNT'
/** Option de la console : l'enseigne peut-elle avoir ses propres comptages ? Absente = oui. Désactivée, les fiches sont gardées mais retirées de l'écran. */
export const OPTION_COMPTAGES = 'TRAFFIC_OWN_COUNTS'
export const cleOption = (tenantId: string) => ({ tenantId, entityType: OPTION_COMPTAGES, entityId: tenantId })
export const optionActive = (values: unknown) => objectValues(values).active !== false

/** Socle commun, livré avec l'application. */
export const COMPTAGES_COMMUNS: Comptage[] = socle.comptages.map(({ id, ...values }) => ({ ...comptageStocke.parse(values), id, version: 0, partage: true }))
export const TRACES: TraceRoute[] = socle.traces.map(t => ({ ...t, geometrie: t.geometrie as Point[][] }))

export class TrafficInputError extends Error {}
type ActeurEnseigne = SessionUser & { tenantId: string }
function acteurEnseigne(actor: SessionUser | null): asserts actor is ActeurEnseigne {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour utiliser Trafic routier.')
}
const saisieActive = async (tenantId: string) => optionActive((await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: cleOption(tenantId) }, select: { values: true } }))?.values)
const perimetre = (actor: ActeurEnseigne) => actor.matrix?.stationScope.type === 'GOVERNORATS' ? codesPerimetre(actor.matrix.stationScope) : [...CODES_GOUVERNORATS]

export async function espaceTrafic(actor: SessionUser | null): Promise<EspaceTrafic> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'traffic')
  const gouvernorats = perimetre(actor), stationsDisponibles = allows(actor.matrix, 'stations')
  const active = await saisieActive(actor.tenantId)
  const fiches = active ? await catalogValues(actor, COMPTAGE) : []
  const propres = fiches.flatMap(f => { const lu = comptageStocke.safeParse(f.values); return lu.success ? [{ ...lu.data, id: f.entityId, version: f.version, partage: false }] : [] })
  const stations = (await stationsPourCarte(actor)).filter(s => gouvernorats.includes(s.gouvernorat))
  return {
    enseigne: actor.brandName ?? 'Enseigne', gouvernorats, stations, stationsDisponibles,
    comptages: [...COMPTAGES_COMMUNS, ...propres].filter(c => gouvernorats.includes(c.gouvernorat)),
    traces: TRACES.filter(t => gouvernorats.includes(t.gouvernorat)),
    saisie: { active, creer: active && allows(actor.matrix, 'traffic', 'create'), modifier: active && allows(actor.matrix, 'traffic', 'update'), supprimer: active && allows(actor.matrix, 'traffic', 'delete') },
    exporter: allows(actor.matrix, 'traffic', 'export'),
  }
}

async function ficheModifiable(actor: ActeurEnseigne, id: string) {
  const fiche = await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: COMPTAGE, entityId: id } } })
  const lu = comptageStocke.safeParse(fiche?.values)
  if (!fiche || !lu.success || !perimetre(actor).includes(lu.data.gouvernorat)) throw new TenantScopeError('Comptage introuvable dans votre périmètre.')
  return fiche
}
async function exigerSaisie(actor: ActeurEnseigne) {
  if (!await saisieActive(actor.tenantId)) throw new TenantScopeError('La saisie de comptages est désactivée pour votre enseigne. Contactez BLACK BARIL.')
}

export async function enregistrerComptage(actor: SessionUser | null, { data, fiche }: z.infer<typeof comptageEntree>) {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'traffic', fiche ? 'update' : 'create')
  await exigerSaisie(actor)
  const avant = fiche ? await ficheModifiable(actor, fiche.id) : null
  // La position fait foi : le gouvernorat n'est jamais demandé ni pris sur parole.
  const gouvernorat = gouvernoratDeDelegation(await lieuParPosition(data.point[1], data.point[0]))
  if (!gouvernorat) throw new TrafficInputError('Ce point est hors de la Tunisie. Replacez-le sur la carte.')
  if (!perimetre(actor).includes(gouvernorat)) throw new TenantScopeError('Ce point est hors de votre périmètre.')
  await writeCatalogValues(actor, COMPTAGE, fiche?.id ?? randomUUID(), { ...data, gouvernorat }, objectValues(avant?.values), 'PRIVATE', fiche?.version ?? 0)
}

export async function supprimerComptage(actor: SessionUser | null, id: string, version: number) {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'traffic', 'delete')
  await exigerSaisie(actor)
  const fiche = await ficheModifiable(actor, id)
  await platformDb.$transaction(async tx => {
    const retire = await tx.tenantCatalogValue.deleteMany({ where: { tenantId: actor.tenantId, entityType: COMPTAGE, entityId: id, version } })
    if (!retire.count) throw new CatalogConflictError()
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: COMPTAGE, entityId: id, action: 'DELETE', before: fiche.values as Prisma.InputJsonValue, after: {} } })
  })
}
