import { NextResponse } from "next/server"
import { platformDb } from "@/lib/db"
import { withPlatformSession } from "@/lib/tenant/route-errors"
import { cleGouvernorat, NOM_GOUVERNORAT_DEFAUT } from "@/lib/territoire/gouvernorats"
import { CANDIDATE_STATUS_LABELS, CONTRACT_STATUS_LABELS } from "@/app/api/franchise/_lib"

export const dynamic = "force-dynamic"
const options = { headers: { "Cache-Control": "private, no-store" } }
const key = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim()
const countBy = (rows: { status: string; _count: { _all: number } }[], labels: Readonly<Record<string, string>>) =>
  rows.map(row => ({ count: row._count._all, label: labels[row.status] ?? "Statut inconnu" }))

export const GET = withPlatformSession(async (request: Request) => {
  const query = new URL(request.url).searchParams
  const tenantId = query.get("tenantId")
  if ([...query.keys()].some(name => name !== "tenantId") || query.getAll("tenantId").length > 1 ||
      (tenantId !== null && (!tenantId.trim() || tenantId.length > 128))) {
    return NextResponse.json({ error: "Référence d’enseigne invalide." }, { ...options, status: 400 })
  }
  if (tenantId) {
    const tenant = await platformDb.brand.findUnique({ where: { id: tenantId }, select: { slug: true } })
    const contract = tenant && await platformDb.saasContract.findUnique({
      where: { brandSlug: tenant.slug }, select: { status: true },
    })
    if (!tenant || !contract) return NextResponse.json({ error: "Enseigne introuvable." }, { ...options, status: 404 })

    const stations = { brandId: tenantId }
    const [network, verification, unverified, radar, candidates, franchise, mismatches, audit] = await Promise.all([
      platformDb.station.count({ where: stations }),
      platformDb.station.aggregate({ where: { ...stations, verifiedBy: { not: "" } }, _max: { lastVerified: true } }),
      platformDb.station.count({ where: { ...stations, verifiedBy: "" } }),
      platformDb.savedCalculation.aggregate({ where: { tenantId, type: "radar-simulation" }, _count: { _all: true }, _max: { createdAt: true } }),
      platformDb.franchiseCandidate.groupBy({ by: ["status"], where: { tenantId, brandSlug: tenant.slug }, _count: { _all: true } }),
      platformDb.franchiseContract.groupBy({ by: ["status"], where: { tenantId, brandSlug: tenant.slug, candidate: { tenantId, brandSlug: tenant.slug } }, _count: { _all: true } }),
      platformDb.franchiseContract.count({ where: { tenantId, NOT: { candidate: { tenantId, brandSlug: tenant.slug } } } }),
      platformDb.tenantDataAudit.aggregate({ where: { tenantId }, _max: { createdAt: true } }),
    ])
    return NextResponse.json({
      tenantId, contractStatus: contract.status,
      stations: { count: network, unverified, verifiedAt: verification._max.lastVerified },
      radar: { count: radar._count._all, savedAt: radar._max.createdAt },
      candidates: countBy(candidates, CANDIDATE_STATUS_LABELS), franchise: countBy(franchise, CONTRACT_STATUS_LABELS),
      mismatches, activityAt: audit._max.createdAt,
    }, options)
  }

  const now = new Date()
  const [governorates, delegations, cites, stations, prices, scheduledPrices, contracts, lastWatch, boundaries] = await Promise.all([
    platformDb.governoratStat.findMany({ select: { name: true, isoCode: true, governorateCode: true }, orderBy: { name: "asc" } }),
    platformDb.demographicDelegation.findMany({ select: { gouvernorat: true, delegation: true, isoCode: true, population: true, governorateCode: true, delegationCode: true } }),
    platformDb.demographicCite.findMany({ select: { gouvernorat: true, delegation: true, population: true, source: true, governorateCode: true, delegationCode: true } }),
    platformDb.station.groupBy({ by: ["governorateCode", "gouvernorat"], _count: { _all: true } }),
    platformDb.fuelPrice.findMany({ where: { effectiveAt: { lte: now } }, orderBy: [{ effectiveAt: "desc" }, { id: "asc" }],
      distinct: ["fuelType"], select: { fuelType: true, effectiveAt: true, decreeNote: true } }),
    platformDb.fuelPrice.count({ where: { effectiveAt: { gt: now } } }),
    platformDb.saasContract.findMany({ select: { brandSlug: true } }),
    platformDb.alertRun.findFirst({ where: { mode: { in: ["MANUAL", "SCHEDULED"] } }, orderBy: { ranAt: "desc" }, select: { ranAt: true, mode: true } }),
    platformDb.administrativeDataset.findFirst({ where: { active: true }, orderBy: { importedAt: "desc" }, select: { source: true, receivedOn: true } }),
  ])
  const tenants = await platformDb.brand.findMany({ where: { slug: { in: contracts.map(row => row.brandSlug) } },
    select: { id: true, name: true }, orderBy: { name: "asc" } })
  // Tout se rapproche par code officiel ; le nom ne sert que pour une ligne sans code.
  const codeDe = (row: { governorateCode: string | null; gouvernorat: string }) => row.governorateCode ?? cleGouvernorat(row.gouvernorat)
  const cleDelegation = (row: { governorateCode: string | null; delegationCode: string | null; gouvernorat: string; delegation: string }) => row.delegationCode ?? `${codeDe(row)}|${key(row.delegation)}`
  const governorateCodes = new Map(governorates.map(row => [row.governorateCode ?? cleGouvernorat(row.name), row.isoCode]))
  const delegationKeys = new Set(delegations.map(cleDelegation))
  const governorateCoverage = governorates.map(row => {
    const code = row.governorateCode ?? cleGouvernorat(row.name)
    const belonging = delegations.filter(delegation => codeDe(delegation) === code)
    return { name: NOM_GOUVERNORAT_DEFAUT.get(code) ?? row.name, stations: stations.filter(station => codeDe(station) === code).reduce((total, station) => total + station._count._all, 0),
      delegations: belonging.length, documented: belonging.filter(delegation => delegation.population !== null).length }
  })
  return NextResponse.json({
    tenants, governorateCoverage, prices, scheduledPrices, lastWatch, boundaries,
    demography: {
      unknownGovernorates: delegations.filter(row => !governorateCodes.has(codeDe(row))).length,
      inconsistentCodes: delegations.filter(row => { const code = governorateCodes.get(codeDe(row)); return Boolean(code && code !== row.isoCode) }).length,
      orphanCites: cites.filter(row => !delegationKeys.has(cleDelegation(row))).length,
      citesWithoutPopulation: cites.filter(row => row.population === null).length,
      sources: [...new Set(cites.map(row => row.source.trim()).filter(Boolean))].sort(),
    },
    unclassifiedStations: stations.filter(row => !governorateCodes.has(codeDe(row)))
      .map(row => ({ name: row.gouvernorat.trim() || "Non renseigné", count: row._count._all })),
  }, options)
})
