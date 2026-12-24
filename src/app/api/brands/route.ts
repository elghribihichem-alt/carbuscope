import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { STATIONS_RETENUES } from "@/lib/tenant/stations-ecartees"
import { couleurEnseigne } from "@/lib/enseigne-couleurs"

export const dynamic = "force-dynamic"

async function matrixHandleGET() {
  const brands = await db.brand.findMany({
    where: { isIndependents: false },
    orderBy: [{ isIndependents: "asc" }, { name: "asc" }],
    include: { _count: { select: { stations: STATIONS_RETENUES } } },
  })
  return NextResponse.json({
    brands: brands.map(b => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      color: couleurEnseigne(b.slug, b.color),
      isIndependents: b.isIndependents,
      stationCount: b._count.stations,
    })),
  })
}

export const GET=withMatrix(matrixHandleGET)
