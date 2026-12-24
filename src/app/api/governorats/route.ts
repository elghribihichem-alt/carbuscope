import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionUser } from "@/lib/auth"
import { nomsEnseigne } from "@/lib/territoire/referentiel"
import { cleGouvernorat } from "@/lib/territoire/gouvernorats"

export const dynamic = "force-dynamic"

async function matrixHandleGET() {
  const actor = await getSessionUser()
  const [stats, grouped, { noms }] = await Promise.all([
    db.governoratStat.findMany({ orderBy: { population: "desc" } }),
    db.station.groupBy({ by: ["governorateCode", "gouvernorat"], _count: { _all: true } }),
    nomsEnseigne(actor?.tenantId),
  ])
  // Par code : comparés par nom exact, Le Kef, Kebili ou Medenine ressortaient à zéro station.
  const counts = new Map<string, number>()
  for (const g of grouped) { const c = g.governorateCode ?? cleGouvernorat(g.gouvernorat); counts.set(c, (counts.get(c) ?? 0) + g._count._all) }
  return NextResponse.json({
    governorats: stats.map(g => { const code = g.governorateCode ?? cleGouvernorat(g.name); return {
      name: g.name, // valeur enregistrée, reprise par les outils existants
      governorateCode: code,
      nom: noms.get(code) ?? g.name,
      population: g.population,
      vehicles: g.vehicles,
      motorizationRate: g.motorizationRate,
      avgFleetAge: g.avgFleetAge,
      delegationCount: g.delegationCount,
      stations: counts.get(code) ?? 0,
    } }),
  })
}

export const GET=withMatrix(matrixHandleGET)
