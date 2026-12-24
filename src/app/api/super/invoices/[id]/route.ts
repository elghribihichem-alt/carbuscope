import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSessionUser } from "@/lib/auth"
import { BillingError, changeInvoice } from "@/lib/saas-billing"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"

const payload = z.union([
  z.object({ status: z.literal("PAYEE") }),
  z.object({ action: z.enum(["prepare", "relancer"]) }),
  z.object({ action: z.enum(["record-sent", "record-failure"]), version: z.number().int().positive() }),
])

export const PATCH = withPlatformSession(async function platformPATCH(
  req: NextRequest, ctx: { params: Promise<{ id: string }> },
) {
  const parsed = payload.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Action de facturation invalide." }, { status: 400 })
  const actor = (await getSessionUser())!
  const { id } = await ctx.params
  const input = parsed.data
  const action = "status" in input ? "pay" : input.action === "relancer" ? "prepare" : input.action
  try {
    return NextResponse.json(await changeInvoice(id, action, actor, "version" in input ? input.version : undefined))
  } catch (error) {
    if (!(error instanceof BillingError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
})
