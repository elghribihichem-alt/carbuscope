import {withPlatformSession} from '@/lib/tenant/route-errors'
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoiceReminders } from "@/lib/saas-billing"
import { serializeInvoice } from "@/lib/saas-server"

export const dynamic = "force-dynamic"

// GET /api/super/invoices?status= — factures avec filtre de statut effectif.
async function platformGET(req: NextRequest) {
  const status = req.nextUrl.searchParams.get("status") // PAYEE | IMPAYEE | RETARD | (vide = toutes)
  const invoices = await db.saasInvoice.findMany({
    include: { contract: true },
    orderBy: { issuedAt: "desc" },
  })
  let dtos = invoices.map(serializeInvoice)
  if (status && status !== "TOUTES") {
    dtos = dtos.filter(i => i.status === status)
  }
  const reminders = await invoiceReminders(dtos)
  return NextResponse.json({
    invoices: dtos.map(i => ({ ...i, reminder: reminders.get(i.id) ?? null })),
    totals: {
      count: dtos.length,
      amount: dtos.reduce((s, i) => s + i.amount, 0),
    },
  })
}

export const GET=withPlatformSession(platformGET)
