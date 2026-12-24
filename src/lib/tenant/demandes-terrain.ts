import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { chiffresDe, demandeStockee, etatDe, type Avis, type Decision, type Demande, type Dossier, type EspaceDemandes, type Operation } from '@/lib/demandes-terrain'
import { dansTerritoire, gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import type { SessionUser } from '@/lib/types'
import { catalogValues, CatalogConflictError, objectValues, writeCatalogValues, type Values } from './catalog'
import { fichePoint } from './fiche-point'
import { requireMatrix } from './matrix'
import { allows, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'

export const DEMANDE = 'LAND_REQUEST'
/** Données personnelles du demandeur : jamais recopiées dans l'historique, qui ne s'efface pas. */
const PERSONNEL = ['demandeur', 'telephone', 'note'] as const
export class DemandeInputError extends Error {}
type Acteur = SessionUser & { tenantId: string }

function acteurEnseigne(actor: SessionUser | null): asserts actor is Acteur {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError('Ouvrez un espace enseigne pour utiliser les demandes de terrain.')
}
function dansPerimetre(actor: Acteur, gouvernorat: string, delegation: string) {
  const territoire = actor.matrix ? territoirePerimetre(actor.matrix.stationScope) : null
  return !territoire || dansTerritoire(territoire, gouvernorat, delegation)
}
const lire = (row: { entityId: string; version: number; values: unknown }): Demande | null => {
  const lu = demandeStockee.safeParse(row.values)
  return lu.success ? { ...lu.data, numero: row.entityId, version: row.version } : null
}

export async function espaceDemandes(actor: SessionUser | null): Promise<EspaceDemandes> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'radar')
  const demandes = (await catalogValues(actor, DEMANDE)).flatMap(r => { const d = lire(r); return d && dansPerimetre(actor, d.gouvernorat, d.delegation) ? [d] : [] })
  return {
    enseigne: actor.brandName ?? 'Enseigne', auteur: actor.name, auteurId: actor.id, demandes: demandes.sort((a, b) => b.numero.localeCompare(a.numero, 'fr', { numeric: true })),
    droits: { creer: allows(actor.matrix, 'radar', 'create'), modifier: allows(actor.matrix, 'radar', 'update'), supprimer: allows(actor.matrix, 'radar', 'delete'), exporter: allows(actor.matrix, 'radar', 'export') },
  }
}

// La position fait foi : le lieu administratif n'est jamais demandé ni pris sur parole.
async function situer(actor: Acteur, d: Dossier) {
  const delegation = await lieuParPosition(d.point[1], d.point[0]), gouvernorat = gouvernoratDeDelegation(delegation)
  if (!delegation || !gouvernorat) throw new DemandeInputError('Ce point est hors de la Tunisie. Replacez le terrain sur la carte.')
  if (!dansPerimetre(actor, gouvernorat, delegation)) throw new TenantScopeError('Ce terrain est hors de votre périmètre.')
  return { gouvernorat, delegation }
}

/** Numéro suivant de l'année. L'historique est relu aussi : le numéro d'une demande supprimée n'est jamais redonné. */
async function numeroSuivant(tenantId: string): Promise<string> {
  const debut = `DT-${new Date().getFullYear()}-`
  const dernier = await platformDb.tenantDataAudit.findFirst({ where: { tenantId, entityType: DEMANDE, entityId: { startsWith: debut } }, orderBy: { entityId: 'desc' }, select: { entityId: true } })
  return debut + String(Number(dernier?.entityId.slice(debut.length) ?? 0) + 1).padStart(4, '0')
}

export async function creerDemande(actor: SessionUser | null, d: Dossier): Promise<string> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'radar', 'create')
  const values = { ...d, ...await situer(actor, d), creeLe: new Date().toISOString(), creePar: actor.name, avis: [], visite: null, compte: null, decisions: [], autorisations: null, contrat: null }
  // Deux demandes ouvertes au même instant visent le même numéro : la seconde prend le suivant.
  for (let essai = 0; ; essai++) {
    const numero = await numeroSuivant(actor.tenantId)
    try { await writeCatalogValues(actor, DEMANDE, numero, values, {}, 'PRIVATE', 0, PERSONNEL); return numero } catch (e) { if (!(e instanceof CatalogConflictError) || essai >= 3) throw e }
  }
}

async function demandeModifiable(actor: Acteur, numero: string) {
  const row = await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: DEMANDE, entityId: numero } } }), demande = row && lire(row)
  if (!row || !demande || !dansPerimetre(actor, demande.gouvernorat, demande.delegation)) throw new TenantScopeError('Demande introuvable dans votre périmètre.')
  return { demande, values: objectValues(row.values) }
}

export async function modifierDemande(actor: SessionUser | null, numero: string, version: number, op: Operation): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'radar', 'update')
  const { demande, values } = await demandeModifiable(actor, numero), maintenant = new Date().toISOString()
  let patch: Values
  switch (op.action) {
    case 'DOSSIER': patch = { ...op.data, ...await situer(actor, op.data) }; break
    case 'AVIS': patch = { avis: [...demande.avis, { ...op.data, id: randomUUID(), le: maintenant, saisiPar: actor.name, saisiParId: actor.id } satisfies Avis] }; break
    case 'RETIRER_AVIS': {
      const avis = demande.avis.find(a => a.id === op.data.id)
      if (!avis) throw new DemandeInputError('Cet avis n’existe plus.')
      if (avis.saisiParId !== actor.id) throw new TenantScopeError('Seule la personne qui a saisi un avis peut le retirer.')
      patch = { avis: demande.avis.filter(a => a !== avis) }; break
    }
    case 'VISITE': patch = { visite: op.data }; break
    case 'COMPTE': patch = { compte: op.data }; break
    case 'DECISION': {
      if (demande.contrat) throw new DemandeInputError('Un contrat est enregistré. Retirez-le avant de changer la décision.')
      const chiffres = chiffresDe(await fichePoint(actor, demande.point[1], demande.point[0], 'station'))
      patch = { decisions: [...demande.decisions, { ...op.data, le: maintenant, saisiPar: actor.name, chiffres } satisfies Decision] }; break
    }
    case 'AUTORISATIONS':
      if (etatDe(demande) !== 'FAVORABLE' && !demande.contrat) throw new DemandeInputError('Les autorisations se suivent après un accord.')
      patch = { autorisations: op.data }; break
    case 'CONTRAT':
      if (op.data && etatDe(demande) !== 'FAVORABLE' && !demande.contrat) throw new DemandeInputError('Le contrat s’enregistre après un accord.')
      patch = { contrat: op.data }; break
  }
  await writeCatalogValues(actor, DEMANDE, numero, patch, Object.fromEntries(Object.keys(patch).map(k => [k, values[k] ?? null])), 'PRIVATE', version, PERSONNEL)
}

export async function supprimerDemande(actor: SessionUser | null, numero: string, version: number): Promise<void> {
  acteurEnseigne(actor)
  await requireMatrix(actor, 'radar', 'delete')
  const { values } = await demandeModifiable(actor, numero), before = Object.fromEntries(Object.entries(values).filter(([k]) => !(PERSONNEL as readonly string[]).includes(k)))
  await platformDb.$transaction(async tx => {
    const retire = await tx.tenantCatalogValue.deleteMany({ where: { tenantId: actor.tenantId, entityType: DEMANDE, entityId: numero, version } })
    if (!retire.count) throw new CatalogConflictError()
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: DEMANDE, entityId: numero, action: 'DELETE', before: before as Prisma.InputJsonObject, after: {} } })
  })
}
