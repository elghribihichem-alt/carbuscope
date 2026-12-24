import {withPlatformSession} from '@/lib/tenant/route-errors'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { STATIONS_RETENUES } from "@/lib/tenant/stations-ecartees"
import { serializeContract, serializeInvoice, serializeAudit } from "@/lib/saas-server"
import { billingMonthKey, summarizeBilling } from "@/lib/saas-billing"
import { effectiveStatusInDb } from "@/lib/saas-server"

export const dynamic = "force-dynamic"

// GET /api/super/overview — KPIs SaaS, renouvellements, factures et audit récents.
// T52-R1 : réponse enrichie de façon ADDITIVE (overdueInvoices, mrrHistory) —
// champs existants strictement inchangés pour ne casser aucun consommateur.
async function platformGET() {
  const now = new Date()
  const [contracts, brandCounts, users, auditRows] = await Promise.all([
    db.saasContract.findMany({ include: { invoices: true }, orderBy: { renewsAt: "asc" } }),
    db.brand.findMany({ include: { _count: { select: { stations: STATIONS_RETENUES } } } }),
    db.user.findMany(),
    db.auditEvent.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
  ])

  const stationBySlug = new Map(brandCounts.map(b => [b.slug, b._count.stations]))

  const dtos = contracts.map(c => serializeContract(c, stationBySlug.get(c.brandSlug) ?? 0))
  const active = dtos.filter(c => c.status === "ACTIF")
  const trials = dtos.filter(c => c.status === "ESSAI")
  const suspended = dtos.filter(c => c.status === "SUSPENDU")

  const allInvoices = contracts.flatMap(c =>
    c.invoices.map(i => ({ i, c }))
  )
  const unpaid = allInvoices.filter(({ i }) => effectiveStatusInDb(i.status, i.dueAt) !== "PAYEE")
  const overdue = unpaid.filter(({ i }) => effectiveStatusInDb(i.status, i.dueAt) === "RETARD")

  const liveContracts = active.filter(c => Date.parse(c.startedAt) <= now.getTime())
  const mrr = liveContracts.reduce((s, c) => s + c.monthlyFee, 0)

  const recentInvoices = await db.saasInvoice.findMany({
    include: { contract: true },
    orderBy: { issuedAt: "desc" },
    take: 6,
  })

  // T52-R1 — factures en retard (statut effectif RETARD) pour la carte
  // « Échéances & renouvellements » : les plus anciennes échéances d'abord.
  const overdueInvoices = contracts
    .flatMap(c => c.invoices.map(i => ({ i, c })))
    .filter(({ i }) => effectiveStatusInDb(i.status, i.dueAt) === "RETARD")
    .sort((a, b) => a.i.dueAt.getTime() - b.i.dueAt.getTime())
    .slice(0, 6)
    .map(({ i, c }) => serializeInvoice({ ...i, contract: c }))

  // Projection rétrospective au tarif actuel, à partir des seuls contrats encore actifs.
  const billing = summarizeBilling(allInvoices.map(({ i }) => i), now)
  const [year, month] = billing.month.split("-").map(Number)
  const mrrHistory = Array.from({ length: 6 }, (_, index) => {
    const mois = new Date(Date.UTC(year, month - 6 + index, 1)).toISOString().slice(0, 7)
    return { mois, mrr: liveContracts.reduce((sum, c) =>
      sum + (billingMonthKey(new Date(c.startedAt)) <= mois ? c.monthlyFee : 0), 0) }
  })

  return NextResponse.json({
    kpis: {
      activeContracts: active.length,
      trials: trials.length,
      suspended: suspended.length,
      mrr,
      arr: mrr * 12,
      invoicesUnpaid: unpaid.length,
      unpaidTotal: unpaid.reduce((s, { i }) => s + i.amount, 0),
      invoicesOverdue: overdue.length,
      activeUsers: users.filter(u => u.active).length,
      stationsManaged: active.reduce((s, c) => s + (stationBySlug.get(c.brandSlug) ?? 0), 0),
    },
    renewals: dtos
      .filter(c => c.status === "ACTIF" || c.status === "ESSAI")
      .slice(0, 4),
    recentInvoices: recentInvoices.map(serializeInvoice),
    audit: auditRows.map(serializeAudit),
    overdueInvoices,
    mrrHistory,
    billing,
  })
}

export const GET=withPlatformSession(platformGET)
