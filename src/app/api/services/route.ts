import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"

export const dynamic = "force-dynamic"

async function matrixHandleGET() {
  const services = await db.service.findMany({ orderBy: { slug: "asc" } })
  return NextResponse.json({ services })
}

export const GET=withMatrix(matrixHandleGET)
