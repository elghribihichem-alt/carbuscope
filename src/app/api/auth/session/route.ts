import {withMatrix} from '@/lib/tenant/matrix-route-guard'
// V7 — GET /api/auth/session : l'utilisateur connecté (ou null).
import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/auth"

export const dynamic = "force-dynamic"

async function auditedGET() {
  const user = await getSessionUser()
  return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } })
}

export const GET=withMatrix(auditedGET)
