// ============================================================================
// CarbuScope — T54-B2 — lib serveur partagée des routes /api/radar/*.
// Charge les données du moteur de scoring depuis la base (gouvernorats INS,
// pouvoir d'achat, foncier, axes routiers, stations en service, délégations,
// configuration OpportunityConfig) et expose des helpers d'authentification.
// Les routes appliquent la Matrice ; les stations sont résolues depuis la
// session et ses modifications privées. Une origine interne ne vaut pas source documentaire.
// ============================================================================

import { sommetsAxe } from '@/lib/road-axes'
import { db } from "@/lib/db"
import { getSessionUser } from "@/lib/auth"
import { loadTenantStations } from '@/lib/tenant/stations'
import { serializeStation } from '@/lib/serialize'
import { stationFieldKnown } from '@/lib/station-source'
import { cleGouvernorat } from '@/lib/territoire/gouvernorats'
import { cleGouvStation } from '@/lib/territoire/station'
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { TenantScopeError } from '@/lib/tenant/prisma-scope'
import type { ScoringProvenance } from '@/lib/radar/scoring-audit'
import { loadDistricts } from '@/lib/tenant/districts'
import { compteDansLeReseau, statutNonVerifie } from "@/lib/statut-station"
import {
  type ScoringInputs,
  type ScoringRoadAxis,
  type ScoringWeights,
} from "@/lib/radar/scoring"

/** Statuts comptés comme « offre en service » (même convention que
 *  computeGovStats — implantation-shared.tsx, fichier gelé). */

/** Poids par défaut (mirroir des valeurs par défaut du schéma Prisma). */
export const DEFAULT_WEIGHTS: ScoringWeights = {
  parc: 30,
  purchasing: 20,
  trafic: 25,
  concurrence: 15,
  foncier: 10,
}

export type RadarThresholds = { zoneBlanche: number; alert: number }

/** Configuration effective du moteur (singleton « default », créé au besoin). */
export async function loadConfig(): Promise<{
  weights: ScoringWeights
  thresholds: RadarThresholds
  updatedBy: string | null
  updatedAt: string
}> {
  let config = await db.opportunityConfig.findUnique({ where: { id: "default" } })
  if (!config) {
    config = await db.opportunityConfig.create({
      data: {
        id: "default",
        weightParc: DEFAULT_WEIGHTS.parc,
        weightPurchasing: DEFAULT_WEIGHTS.purchasing,
        weightTrafic: DEFAULT_WEIGHTS.trafic,
        weightConcurrence: DEFAULT_WEIGHTS.concurrence,
        weightFoncier: DEFAULT_WEIGHTS.foncier,
      },
    })
  }
  return {
    weights: {
      parc: config.weightParc,
      purchasing: config.weightPurchasing,
      trafic: config.weightTrafic,
      concurrence: config.weightConcurrence,
      foncier: config.weightFoncier,
    },
    thresholds: {
      zoneBlanche: config.zoneBlancheThreshold,
      alert: config.alertThreshold,
    },
    updatedBy: config.updatedBy,
    updatedAt: config.updatedAt.toISOString(),
  }
}

/** Clé d'une ligne statistique : le code posé en R3, sinon l'écriture reconnue. */
const cleLigne = (r: { governorateCode?: string | null; gouvernorat: string }) => r.governorateCode ?? cleGouvernorat(r.gouvernorat)
const cleStat = (g: { governorateCode?: string | null; name: string }) => g.governorateCode ?? cleGouvernorat(g.name)

type LigneDelegation = {
  gouvernorat: string; delegation: string; governorateCode?: string | null; delegationCode?: string | null; population: number | null
  vehiclesLight: number | null; vehiclesUtility: number | null; vehiclesHeavy: number | null; vehiclesBuses: number | null; vehiclesMotorcycles: number | null
}
/**
 * Une ligne par délégation officielle. Deux lignes statistiques d'un même code (Moknine et Sidi Bennour, Skhira et
 * Ouled Dhaou) sont additionnées : ce sont deux parties d'une même délégation. Une ligne sans code reste seule.
 */
function delegationsParCode(rows: LigneDelegation[], govRows: { name: string; governorateCode?: string | null }[], noms: Map<string, string>): ScoringInputs['delegations'] {
  const nomStat = new Map(govRows.map(g => [cleStat(g), g.name])), groupes = new Map<string, LigneDelegation[]>()
  for (const d of rows) { const cle = d.delegationCode ?? `${d.gouvernorat}|${d.delegation}`; groupes.set(cle, [...(groupes.get(cle) ?? []), d]) }
  const somme = (valeurs: (number | null)[]) => valeurs.every(v => v == null) ? null : valeurs.reduce<number>((t, v) => t + (v ?? 0), 0)
  return [...groupes.values()].map(lignes => {
    const d = lignes[0], code = cleLigne(d)
    const vehicules = lignes.flatMap(l => [l.vehiclesLight, l.vehiclesUtility, l.vehiclesHeavy, l.vehiclesBuses, l.vehiclesMotorcycles])
    return {
      gouvernorat: nomStat.get(code) ?? d.gouvernorat, governorateCode: code, delegationCode: d.delegationCode ?? null,
      gouvernoratNom: noms.get(code) ?? d.gouvernorat, delegation: (d.delegationCode && noms.get(d.delegationCode)) || d.delegation,
      population: somme(lignes.map(l => l.population)), parcComplete: vehicules.every(v => v !== null), parc: somme(vehicules),
    }
  })
}

/** Charge les entrées complètes du moteur (calculs purs dans scoring.ts). */
export async function loadScoringInputs(): Promise<ScoringInputs> {
  const actor = await getSessionUser()
  if (!actor) throw new TenantScopeError('Connexion requise.')
  const [govRows, purchasingRows, landRows, roadRows, stationRows, delegRows, districtConfig, { noms }] =
    await Promise.all([
      db.governoratStat.findMany({
        select: { name: true, governorateCode: true, population: true, vehicles: true, estimated: true, updatedAt: true },
        orderBy: { name: "asc" },
      }),
      db.purchasingPower.findMany({
        select: { gouvernorat: true, governorateCode: true, index: true, estimated: true, updatedAt: true },
      }),
      db.landIndicator.findMany({
        select: { gouvernorat: true, governorateCode: true, pricePerM2: true, availability: true, estimated: true, updatedAt: true },
      }),
      db.roadAxis.findMany({
        select: { tmj: true, heavyVehiclePct: true, segments: true },
      }),
      loadTenantStations(actor),
      db.demographicDelegation.findMany({
        select: {
          gouvernorat: true,
          delegation: true,
          governorateCode: true,
          delegationCode: true,
          population: true,
          vehiclesLight: true,
          vehiclesUtility: true,
          vehiclesHeavy: true,
          vehiclesBuses: true,
          vehiclesMotorcycles: true,
        },
        orderBy: [{ gouvernorat: "asc" }, { delegation: "asc" }],
      }),
      loadDistricts(actor),
      nomsEnseigne(actor.tenantId),
    ])

  const purchasingByGov = new Map(purchasingRows.map(p => [cleLigne(p), p]))
  const landByGov = new Map(landRows.map(l => [cleLigne(l), l]))
  const stations = stationRows.map(serializeStation)
  const stationsByGov = new Map<string, number>()
  const stationEvidence: ScoringProvenance['stations'] = {}
  for (const station of stations) {
    const key = cleGouvStation(station)
    const evidence = stationEvidence[key] ?? { total: 0, unknownStatus: 0, sources: [], deliveries: [] }
    evidence.total++
    // Règle unique partagée avec /zones (src/lib/statut-station.ts) :
    // présomption d'existence, et l'incertitude se déclare dans unknownStatus.
    const statutConnu = stationFieldKnown(station, 'status')
    if (statutNonVerifie(station.status, statutConnu)) evidence.unknownStatus++
    if (compteDansLeReseau(station.status, statutConnu)) stationsByGov.set(key, (stationsByGov.get(key) ?? 0) + 1)
    if (station.source) {
      const source = `${station.source.provider} · ${station.source.file}`
      if (!evidence.sources.includes(source)) evidence.sources.push(source)
      if (station.source.deliveryDate && !evidence.deliveries.includes(station.source.deliveryDate)) evidence.deliveries.push(station.source.deliveryDate)
    }
    stationEvidence[key] = evidence
  }
  const provenance: ScoringProvenance = {
    governorats: Object.fromEntries(govRows.map(g => [cleStat(g), { origin: 'GovernoratStat · référentiel démographique', estimated: g.estimated, updatedAt: g.updatedAt?.toISOString() ?? null, source: null }])),
    purchasing: Object.fromEntries(purchasingRows.map(p => [cleLigne(p), { origin: 'PurchasingPower · indice synthétique', estimated: p.estimated, updatedAt: p.updatedAt?.toISOString() ?? null, source: null }])),
    land: Object.fromEntries(landRows.map(l => [cleLigne(l), { origin: 'LandIndicator · indicateur territorial', estimated: l.estimated, updatedAt: l.updatedAt?.toISOString() ?? null, source: null }])),
    stations: stationEvidence,
    roads: { count: roadRows.length, source: null, observedOn: null },
    restricted: actor.role !== 'SUPER_ADMIN' && actor.matrix?.stationScope.type !== 'ALL',
    districts: districtConfig.districts.map(district => ({ name: district.name, governorates: district.gouvernorats })),
  }

  return {
    governorats: govRows.map(g => ({
      name: g.name,
      governorateCode: cleStat(g),
      nom: noms.get(cleStat(g)) ?? g.name,
      population: g.population,
      vehicles: g.vehicles,
      stationsInService: stationsByGov.get(cleStat(g)) ?? 0,
      purchasing: purchasingByGov.has(cleStat(g))
        ? { index: purchasingByGov.get(cleStat(g))!.index }
        : null,
      land: landByGov.has(cleStat(g))
        ? {
            pricePerM2: landByGov.get(cleStat(g))!.pricePerM2,
            availability: landByGov.get(cleStat(g))!.availability,
          }
        : null,
    })),
    // Critère trafic : seuls les axes dont le TMJ est SOURCÉ (jamais d'axe sans comptage, jamais de valeur inventée).
    roads: roadRows.filter(r => r.tmj != null).map(r => ({
      tmj: r.tmj!,
      heavyVehiclePct: r.heavyVehiclePct ?? 0,
      segments: sommetsAxe(r.segments) as ScoringRoadAxis["segments"],
    })),
    delegations: delegationsParCode(delegRows, govRows, noms),
    provenance,
  }
}

/** Exige une session valide → 401 sinon (pattern des routes admin). */
export async function requireSessionOr401(): Promise<
  { ok: true; email: string; role: string } | { ok: false; email: null; role: null }
> {
  const session = await getSessionUser()
  if (!session) return { ok: false, email: null, role: null }
  return { ok: true, email: session.email, role: session.role }
}

/** Exige la Super Administration → 401 (non connecté) / 403 (rôle insuffisant). */
export async function requireSuperAdmin(): Promise<
  { ok: true; email: string } | { ok: false; status: number; error: string }
> {
  const session = await getSessionUser()
  if (!session) {
    return {
      ok: false,
      status: 401,
      error: "Connexion requise — cette action est réservée à la Super Administration.",
    }
  }
  if (session.role !== "SUPER_ADMIN") {
    return {
      ok: false,
      status: 403,
      error: "Action réservée à la Super Administration.",
    }
  }
  return { ok: true, email: session.email }
}
