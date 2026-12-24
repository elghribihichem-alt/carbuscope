import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"

export const dynamic = "force-dynamic"

async function matrixHandleGET() {
  const projects = await db.infraProject.findMany({ orderBy: { name: "asc" } })
  return NextResponse.json({ projects })
}

export const GET=withMatrix(matrixHandleGET)
