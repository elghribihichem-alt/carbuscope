import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionUser } from "@/lib/auth"
import { serializeDemographicCite, serializeDemographicDelegation, serializeDemographicGouvernorat } from "@/lib/saas-server"
import type { DemographicAccessLevel } from "@/lib/saas"
import {
  applyDelegationUpdate, applyGouvernoratUpdate,
  validateDelegationValues, validateGouvernoratValues,
} from "@/lib/demographie-server"
import { libellesDemographie } from "@/lib/territoire/demographie"

export const dynamic = "force-dynamic"

// /api/demographie (T37/T45 — transversalité, volet « Paramétrage ») : données
// démographiques pour un utilisateur AUTORISÉ (accès accordé par la Super
// Administration). GET → { access, governorats, delegations?, cites? }
// — les délégations ne sont servies qu'au niveau DELEGATIONS, les cités du
// 3ᵉ niveau qu'au niveau CITES (lecture seule : l'édition des cités reste
// réservée à la Super Administration). POST (action maj-delegation /
// maj-gouvernorat) réservé aux accès avec canEdit, dans la limite du niveau
// accordé ; chaque écriture est auditée (kind DEMOGRAPHIE).

async function resolveAccess(userId: string): Promise<{
  userId: string
  level: DemographicAccessLevel
  canEdit: boolean
} | null> {
  const access = await db.demographicAccess.findUnique({ where: { userId } })
  if (!access) return null
  return {
    userId,
    level: access.level === "CITES" ? "CITES" : access.level === "DELEGATIONS" ? "DELEGATIONS" : "GOUVERNORATS",
    canEdit: access.canEdit,
  }
}

async function matrixHandleGET() {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: "Connexion requise." }, { status: 401 })
  const access = await resolveAccess(actor.id)
  if (!access) {
    return NextResponse.json({ access: null })
  }
  const [noms, governorats, delegations, cites] = await Promise.all([
    libellesDemographie(actor.tenantId),
    db.governoratStat.findMany({ orderBy: { isoCode: "asc" } }),
    access.level === "DELEGATIONS" || access.level === "CITES"
      ? db.demographicDelegation.findMany({ orderBy: [{ isoCode: "asc" }, { delegation: "asc" }] })
      : Promise.resolve([]),
    access.level === "CITES"
      ? db.demographicCite.findMany({ orderBy: [{ gouvernorat: "asc" }, { delegation: "asc" }, { cite: "asc" }] })
      : Promise.resolve([]),
  ])
  return NextResponse.json({
    access: { level: access.level, canEdit: access.canEdit },
    governorats: governorats.map(g => serializeDemographicGouvernorat(noms.ligneGouvernorat(g))),
    delegations: delegations.map(d => serializeDemographicDelegation(noms.ligne(d))),
    cites: cites.map(c => serializeDemographicCite(noms.ligne(c))),
  })
}

async function matrixHandlePOST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 })
  }
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: "Connexion requise." }, { status: 401 })
  const email = actor.email
  const access = await resolveAccess(actor.id)
  if (!access) {
    return NextResponse.json({ error: "Aucun accès au module Démographie pour ce compte" }, { status: 403 })
  }
  if (!access.canEdit) {
    return NextResponse.json({ error: "L'édition du module Démographie n'est pas autorisée pour ce compte (lecture seule)" }, { status: 403 })
  }

  if (body.action === "maj-gouvernorat") {
    const id = typeof body.id === "string" ? body.id : ""
    if (!id) return NextResponse.json({ error: "Identifiant de gouvernorat requis" }, { status: 400 })
    const check = validateGouvernoratValues(body.values)
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })
    const res = await applyGouvernoratUpdate(id, check.values, email, actor.tenantId)
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    return NextResponse.json({ governorat: res.row })
  }

  if (body.action === "maj-delegation") {
    if (access.level !== "DELEGATIONS") {
      return NextResponse.json({ error: "Les délégations ne sont pas visibles pour ce compte (niveau gouvernorats)" }, { status: 403 })
    }
    const id = typeof body.id === "string" ? body.id : ""
    if (!id) return NextResponse.json({ error: "Identifiant de délégation requis" }, { status: 400 })
    const check = validateDelegationValues(body.values)
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })
    const res = await applyDelegationUpdate(id, check.values, email, actor.tenantId)
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    return NextResponse.json({ delegation: res.row })
  }

  return NextResponse.json({ error: "Action inconnue — maj-delegation ou maj-gouvernorat" }, { status: 400 })
}

export const GET=withMatrix(matrixHandleGET)

export const POST=withMatrix(matrixHandlePOST)
