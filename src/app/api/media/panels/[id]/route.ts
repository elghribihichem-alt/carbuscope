import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
// PATCH /api/media/panels/[id] — modification d'un panneau (SA) : identité,
// support, localisation, photos, autorisation municipale, statut.
// DELETE — suppression (les faces partent en cascade).

import { NextRequest, NextResponse } from "next/server"
import { requireMedia, json400, json403, json404, logMediaAudit } from "../../_lib"
import { MEDIA_CAPS } from "@/lib/media/shared"
import { db } from "@/lib/db"
import { codesLieu, LieuInconnuError, reponseLieuInconnu } from "@/lib/territoire/rattacher"

export const dynamic = "force-dynamic"

const PANEL_FIELDS: Record<string, "string" | "number" | "date" | "json"> = {
  name: "string", supportType: "string", format: "string", technology: "string",
  mediaType: "string", illumination: "string", status: "string", rue: "string",
  governorat: "string", delegation: "string", ville: "string", authorizationRef: "string",
  widthCm: "number", heightCm: "number", heightAboveGroundM: "number", lat: "number", lng: "number",
  authorizationStart: "date", authorizationEnd: "date",
  photos: "json",
}

async function handlePATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const guard = await requireMedia(req)
  if ("error" in guard) return guard.error
  const { ctx } = guard
  if (!MEDIA_CAPS[ctx.role].manageReferential) return json403("Modification réservée à la Super Administration.")

  const panel = await db.mediaPanel.findUnique({ where: { id } })
  if (!panel) return json404()
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return json400("Corps invalide.")

  const data: Record<string, unknown> = {}
  const changes: string[] = []
  for (const [k, v] of Object.entries(body)) {
    const type = PANEL_FIELDS[k]
    if (!type) continue
    if (k === "mediaType") data[k] = v === "URBAIN" || v === "MOBILE" ? v : undefined // ferroviaire retiré
    else if (type === "string") data[k] = typeof v === "string" ? v.trim() : undefined
    else if (type === "number") {
      const n = Number(v)
      if (Number.isFinite(n)) data[k] = n
    } else if (type === "date") {
      if (v === null) data[k] = null
      else if (typeof v === "string" && !Number.isNaN(new Date(v).getTime())) data[k] = new Date(v)
    } else if (type === "json") {
      if (Array.isArray(v)) data[k] = v
    }
    if (data[k] !== undefined) changes.push(k)
  }
  if (Object.keys(data).length === 0) return json400("Aucun champ modifiable fourni.")
  // Référentiel territorial (R4a) : un lieu ou une position modifiés recalculent les codes.
  const lieuModifie = ["lat", "lng", "governorat", "delegation"].some(k => data[k] !== undefined) || typeof body.governorateCode === "string"
  if (lieuModifie) {
    try {
      const codes = await codesLieu({
        lat: (data.lat as number | undefined) ?? panel.lat, lng: (data.lng as number | undefined) ?? panel.lng,
        gouvernorat: (data.governorat as string | undefined) ?? panel.governorat, delegation: (data.delegation as string | undefined) ?? panel.delegation,
        governorateCode: typeof body.governorateCode === "string" ? body.governorateCode : null,
        delegationCode: typeof body.delegationCode === "string" ? body.delegationCode : null,
      })
      data.governorateCode = codes.governorateCode; data.delegationCode = codes.delegationCode
    } catch (e) { if (e instanceof LieuInconnuError) return NextResponse.json(reponseLieuInconnu(e), { status: 400 }); throw e }
  }

  await db.mediaPanel.update({ where: { id }, data: data as never })
  await logMediaAudit(ctx, req, {
    action: "EDIT", entityType: "PANEL", entityId: id, entityLabel: panel.code,
    field: changes.join(", "),
    oldValue: "—", newValue: changes.map(c => `${c}=${String(body[c])}`).join(" · ").slice(0, 480),
  })
  return NextResponse.json({ ok: true })
}

async function handleDELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const guard = await requireMedia(req)
  if ("error" in guard) return guard.error
  const { ctx } = guard
  if (!MEDIA_CAPS[ctx.role].manageReferential) return json403("Suppression réservée à la Super Administration.")

  const panel = await db.mediaPanel.findUnique({ where: { id }, include: { _count: { select: { faces: true } } } })
  if (!panel) return json404()
  await db.mediaPanel.delete({ where: { id } })
  await logMediaAudit(ctx, req, {
    action: "DELETE", entityType: "PANEL", entityId: id,
    entityLabel: `${panel.code} (+${panel._count.faces} faces)`, oldValue: "—", newValue: "—",
  })
  return NextResponse.json({ ok: true })
}

export const PATCH=withMatrix(withTenantErrors(handlePATCH))

export const DELETE=withMatrix(withTenantErrors(handleDELETE))
