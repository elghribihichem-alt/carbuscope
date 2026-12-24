import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { STATIONS_RETENUES } from "@/lib/tenant/stations-ecartees"
import { couleurEnseigne } from "@/lib/enseigne-couleurs"

export const dynamic = "force-dynamic"

async function matrixHandleGET() {
  const [brands, total] = await Promise.all([
    db.brand.findMany({ where: { isIndependents: false }, include: { _count: { select: { stations: STATIONS_RETENUES } } } }),
    db.station.count(),
  ])
  return NextResponse.json({
    data: brands
      .map(b => ({
        brand: b.name,
        slug: b.slug,
        color: couleurEnseigne(b.slug, b.color),
        stations: b._count.stations,
        sharePct: total ? Math.round((b._count.stations / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.stations - a.stations),
  })
}

export const GET=withMatrix(matrixHandleGET)
