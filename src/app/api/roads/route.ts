import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { lignesAxe } from "@/lib/road-axes"

export const dynamic = "force-dynamic"

// ?code=RN1 : un seul axe (tiroir de carte de l'onglet « Par axe ») au lieu des 269 (1,2 Mo).
async function matrixHandleGET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.trim().toUpperCase()
  const roads = await db.roadAxis.findMany(code ? { where: { code } } : undefined)
  return NextResponse.json({
    roads: roads.map(r => ({
      id: r.id,
      code: r.code,
      name: r.name,
      type: r.type,
      tmj: r.tmj,
      heavyVehiclePct: r.heavyVehiclePct,
      lignes: lignesAxe(r.segments),
      famille: r.famille,
      source: r.source,
    })),
  })
}

export const GET=withMatrix(matrixHandleGET)
