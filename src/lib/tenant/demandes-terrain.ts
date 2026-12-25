import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { chiffresDe, etatDe, OBJETS, SCHEMAS, type Avis, type Decision, type Demande, type Dossier, type EspaceDemandes, type Operation } from '@/lib/demandes-terrain'
import { dansTerritoire, gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { lieuParPosition } from '@/lib/territoire/rattacher'
import type { ObjectifPoint } from '@/lib/fiche-point-types'
import type { SessionUser } from '@/lib/types'
import { catalogValues, CatalogConflictError, objectValues, writeCatalogValues, type Values } from './catalog'
import { fichePoint } from './fiche-point'
import { requireMatrix } from './matrix'
import { allows, territoirePerimetre } from './matrix-policy'
import { TenantScopeError } from './prisma-scope'

/** Droit du module et nom dans l'historique, pour chaque sorte de dossier. */
const ACCES = { station: { module: 'radar', trace: 'LAND_REQUEST' }, hub: { module: 'hubs', trace: 'HUB_REQUEST' } } as const
/** Données personnelles du demandeur : jamais recopiées dans l'historique, qui ne s'efface pas. */
const PERSONNEL = ['demandeur', 'telephone', 'note'] as const
export class DemandeInputError extends Error {}
type Acteur = SessionUser & { tenantId: string }

function acteurEnseigne(o: ObjectifPoint, actor: SessionUser | null): asserts actor is Acteur {
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') throw new TenantScopeError(`Ouvrez un espace enseigne pour utiliser ${OBJETS[o].module}.`)
}
function dansPerimetre(actor: Acteur, gouvernorat: string, delegation: string) {
  const territoire = actor.matrix ? territoirePerimetre(actor.matrix.stationScope) : null
  return !territoire || dansTerritoire(territoire, gouvernorat, delegation)
}
const lire = (o: ObjectifPoint, row: { entityId: string; version: number; values: unknown }): Demande | null => {
  const lu = SCHEMAS[o].stockee.safeParse(row.values)
  return lu.success ? { ...lu.data, numero: row.entityId, version: row.version } : null
}

export async function espaceDemandes(objet: ObjectifPoint, actor: SessionUser | null): Promise<EspaceDemandes> {
  acteurEnseigne(objet, actor)
  await requireMatrix(actor, ACCES[objet].module)
  const demandes = (await catalogValues(actor, ACCES[objet].trace)).flatMap(r => { const d = lire(objet, r); return d && dansPerimetre(actor, d.gouvernorat, d.delegation) ? [d] : [] })
  return {
    objet, enseigne: actor.brandName ?? 'Enseigne', auteur: actor.name, auteurId: actor.id, demandes: demandes.sort((a, b) => b.numero.localeCompare(a.numero, 'fr', { numeric: true })),
    droits: { creer: allows(actor.matrix, ACCES[objet].module, 'create'), modifier: allows(actor.matrix, ACCES[objet].module, 'update'), supprimer: allows(actor.matrix, ACCES[objet].module, 'delete'), exporter: allows(actor.matrix, ACCES[objet].module, 'export') },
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
async function numeroSuivant(objet: ObjectifPoint, tenantId: string): Promise<string> {
  const debut = `${OBJETS[objet].prefixe}-${new Date().getFullYear()}-`
  const dernier = await platformDb.tenantDataAudit.findFirst({ where: { tenantId, entityType: ACCES[objet].trace, entityId: { startsWith: debut } }, orderBy: { entityId: 'desc' }, select: { entityId: true } })
  return debut + String(Number(dernier?.entityId.slice(debut.length) ?? 0) + 1).padStart(4, '0')
}

export async function creerDemande(objet: ObjectifPoint, actor: SessionUser | null, d: Dossier): Promise<string> {
  acteurEnseigne(objet, actor)
  await requireMatrix(actor, ACCES[objet].module, 'create')
  const values = { ...d, ...await situer(actor, d), creeLe: new Date().toISOString(), creePar: actor.name, avis: [], visite: null, compte: null, decisions: [], autorisations: null, contrat: null }
  // Deux demandes ouvertes au même instant visent le même numéro : la seconde prend le suivant.
  for (let essai = 0; ; essai++) {
    const numero = await numeroSuivant(objet, actor.tenantId)
    try { await writeCatalogValues(actor, ACCES[objet].trace, numero, values, {}, 'PRIVATE', 0, PERSONNEL); return numero } catch (e) { if (!(e instanceof CatalogConflictError) || essai >= 3) throw e }
  }
}

async function demandeModifiable(objet: ObjectifPoint, actor: Acteur, numero: string) {
  const row = await platformDb.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId: actor.tenantId, entityType: ACCES[objet].trace, entityId: numero } } }), demande = row && lire(objet, row)
  if (!row || !demande || !dansPerimetre(actor, demande.gouvernorat, demande.delegation)) throw new TenantScopeError('Dossier introuvable dans votre périmètre.')
  return { demande, values: objectValues(row.values) }
}

export async function modifierDemande(objet: ObjectifPoint, actor: SessionUser | null, numero: string, version: number, op: Operation): Promise<void> {
  acteurEnseigne(objet, actor)
  await requireMatrix(actor, ACCES[objet].module, 'update')
  const { demande, values } = await demandeModifiable(objet, actor, numero), maintenant = new Date().toISOString()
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
      const chiffres = chiffresDe(await fichePoint(actor, demande.point[1], demande.point[0], objet))
      patch = { decisions: [...demande.decisions, { ...op.data, le: maintenant, saisiPar: actor.name, chiffres } satisfies Decision] }; break
    }
    case 'AUTORISATIONS':
      if (objet !== 'station') throw new DemandeInputError('Le suivi des autorisations concerne les stations.')
      if (etatDe(demande) !== 'FAVORABLE' && !demande.contrat) throw new DemandeInputError('Les autorisations se suivent après un accord.')
      patch = { autorisations: op.data }; break
    case 'CONTRAT':
      if (op.data && etatDe(demande) !== 'FAVORABLE' && !demande.contrat) throw new DemandeInputError('Le contrat s’enregistre après un accord.')
      patch = { contrat: op.data }; break
  }
  await writeCatalogValues(actor, ACCES[objet].trace, numero, patch, Object.fromEntries(Object.keys(patch).map(k => [k, values[k] ?? null])), 'PRIVATE', version, PERSONNEL)
}

export async function supprimerDemande(objet: ObjectifPoint, actor: SessionUser | null, numero: string, version: number): Promise<void> {
  acteurEnseigne(objet, actor)
  await requireMatrix(actor, ACCES[objet].module, 'delete')
  const { values } = await demandeModifiable(objet, actor, numero), before = Object.fromEntries(Object.entries(values).filter(([k]) => !(PERSONNEL as readonly string[]).includes(k)))
  await platformDb.$transaction(async tx => {
    const retire = await tx.tenantCatalogValue.deleteMany({ where: { tenantId: actor.tenantId, entityType: ACCES[objet].trace, entityId: numero, version } })
    if (!retire.count) throw new CatalogConflictError()
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: ACCES[objet].trace, entityId: numero, action: 'DELETE', before: before as Prisma.InputJsonObject, after: {} } })
  })
}
