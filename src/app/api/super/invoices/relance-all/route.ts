import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { BillingError, changeInvoice } from "@/lib/saas-billing"
import { withPlatformSession } from "@/lib/tenant/route-errors"

export const dynamic = "force-dynamic"

export const POST = withPlatformSession(async function platformPOST(_req: Request) {
  const actor = (await getSessionUser())!
  const invoices = await db.saasInvoice.findMany({ where: { status: { not: "PAYEE" } }, select: { id: true, number: true } })
  let prepared = 0, skipped = 0, totalMillimes = 0
  const blocked: { number: string; reason: string }[] = []
  for (const { id, number } of invoices) {
    try {
      const result = await changeInvoice(id, "prepare", actor, undefined, true)
      if (result.prepared) {
        prepared++
        totalMillimes += Math.round(result.invoice.amount * 1000)
      } else skipped++
    } catch (error) {
      if (!(error instanceof BillingError)) throw error
      blocked.push({ number, reason: error.message })
    }
  }
  return NextResponse.json({ prepared, relanced: prepared, skipped, blocked, totalMillimes })
})
