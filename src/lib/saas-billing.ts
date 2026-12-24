import type { Prisma } from "@prisma/client"
import { z } from "zod"
import { platformDb } from "@/lib/db"
import { serializeInvoice } from "@/lib/saas-server"

const entityType = "SAAS_INVOICE_REMINDER"
const email = z.string().email()
const reminderSchema = z.object({
  state: z.enum(["PREPARED", "SENT", "FAILED", "CLOSED"]),
  recipient: email,
  preparedAt: z.string(),
  changedAt: z.string(),
})
type Reminder = z.infer<typeof reminderSchema>
type Actor = { id: string; name: string; email: string }
type Action = "prepare" | "record-sent" | "record-failure" | "pay"

export async function invoiceReminders(invoices: { id: string; brandSlug: string }[]) {
  if (!invoices.length) return new Map<string, Reminder & { version: number }>()
  const brandByInvoice = new Map(invoices.map(row => [row.id, row.brandSlug]))
  const records = await platformDb.tenantCatalogValue.findMany({
    where: { entityType, entityId: { in: invoices.map(row => row.id) } },
    include: { tenant: { select: { slug: true } } },
  })
  return new Map(records.flatMap(row => {
    const result = reminderSchema.safeParse(row.values)
    return result.success && row.tenant.slug === brandByInvoice.get(row.entityId)
      ? [[row.entityId, { ...result.data, version: row.version }] as const] : []
  }))
}

export class BillingError extends Error {
  constructor(message: string, readonly status = 409) { super(message) }
}

export function changeInvoice(id: string, action: Action, actor: Actor, version?: number, bulk = false) {
  return platformDb.$transaction(async tx => {
    // Sérialise la préparation, la déclaration et l'encaissement d'une même facture.
    await tx.$queryRaw`SELECT "id" FROM "SaasInvoice" WHERE "id" = ${id} FOR UPDATE`
    const invoice = await tx.saasInvoice.findUnique({ where: { id }, include: { contract: true } })
    if (!invoice) throw new BillingError("Facture introuvable.", 404)
    if (invoice.status === "PAYEE") throw new BillingError("Facture déjà encaissée.")

    const { number } = invoice
    const { brandSlug, contactEmail } = invoice.contract
    const tenant = await tx.brand.findUnique({ where: { slug: brandSlug }, select: { id: true } })
    if (!tenant && action !== "pay") throw new BillingError("Enseigne de facturation introuvable.")
    const key = tenant ? { tenantId: tenant.id, entityType, entityId: id } : null
    const record = key && await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    const current = record ? reminderSchema.parse(record.values) : null
    const now = new Date()
    const changedAt = now.toISOString()

    async function audit(code: string, message: string, before: Prisma.InputJsonObject, after: Prisma.InputJsonObject) {
      if (tenant) await tx.tenantDataAudit.create({ data: {
        tenantId: tenant.id, actorId: actor.id, actorName: actor.name,
        entityType: code === "PAY" ? "SAAS_INVOICE" : entityType, entityId: id, action: code, before, after,
      } })
      await tx.auditEvent.create({ data: { kind: "FACTURE", actor: actor.email, brandSlug, message: `${number} · ${message}` } })
    }

    async function save(next: Reminder, message: string) {
      if (!key) throw new BillingError("Enseigne de facturation introuvable.")
      if (record) {
        await tx.tenantCatalogValue.update({
          where: { tenantId_entityType_entityId: key },
          data: { values: next, version: { increment: 1 } },
        })
      } else {
        await tx.tenantCatalogValue.create({ data: { ...key, kind: "PRIVATE", values: next } })
      }
      await audit(next.state, message, current ?? {}, next)
    }

    if (action === "pay") {
      const updated = await tx.saasInvoice.update({
        where: { id }, data: { status: "PAYEE", paidAt: now }, include: { contract: true },
      })
      if (current?.state === "PREPARED") {
        await save({ ...current, state: "CLOSED", changedAt }, "Relance clôturée après encaissement")
      }
      await audit("PAY", "Encaissement enregistré", { status: invoice.status }, { status: "PAYEE", paidAt: changedAt, amount: invoice.amount })
      return { invoice: serializeInvoice(updated), prepared: false }
    }

    if (action === "prepare") {
      if (bulk ? record : current?.state === "PREPARED") return { invoice: serializeInvoice(invoice), prepared: false }
      const recipient = email.safeParse(contactEmail.trim())
      if (!recipient.success) throw new BillingError("Renseignez une adresse de facturation valide dans le contrat.", 422)
      await save({ state: "PREPARED", recipient: recipient.data, preparedAt: changedAt, changedAt }, "Relance préparée")
      return { invoice: serializeInvoice(invoice), prepared: true }
    }

    if (current?.state !== "PREPARED" || version !== record?.version) {
      throw new BillingError("La relance a changé. Actualisez la facture.")
    }
    const sent = action === "record-sent"
    await save(
      { ...current, state: sent ? "SENT" : "FAILED", changedAt },
      sent ? "Envoi de la relance déclaré par l’administrateur" : "Échec d’envoi de la relance déclaré par l’administrateur",
    )
    return { invoice: serializeInvoice(invoice), prepared: false }
  })
}

const billingMonth = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit" })
export const billingMonthKey = (date: Date) => billingMonth.format(date)

export function summarizeBilling(
  invoices: { issuedAt: Date; paidAt: Date | null; amount: number; status: string }[],
  now: Date,
) {
  const month = billingMonthKey(now)
  let billed = 0, collected = 0, billedCount = 0, collectedCount = 0, undatedPayments = 0
  for (const invoice of invoices) {
    if (invoice.issuedAt <= now && billingMonthKey(invoice.issuedAt) === month) {
      billed += Math.round(invoice.amount * 1000)
      billedCount++
    }
    if (invoice.status !== "PAYEE") continue
    if (!invoice.paidAt) undatedPayments++
    else if (invoice.paidAt <= now && billingMonthKey(invoice.paidAt) === month) {
      collected += Math.round(invoice.amount * 1000)
      collectedCount++
    }
  }
  return { month, billed: billed / 1000, collected: collected / 1000, billedCount, collectedCount, undatedPayments }
}
