import {withPlatformSession} from '@/lib/tenant/route-errors'
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { serializeUser } from "@/lib/saas-server"
import { couleurEnseigne } from "@/lib/enseigne-couleurs"

export const dynamic = "force-dynamic"

// GET /api/super/users — comptes utilisateurs de la plateforme (toutes enseignes).
async function platformGET() {
  const [users, contracts, owners] = await Promise.all([
    db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.saasContract.findMany(),
    db.tenantMemberAccess.findMany({ where: { isOwner: true }, select: { userId: true } }),
  ])
  const contractBySlug = new Map(contracts.map(c => [c.brandSlug, c]))
  const ownerIds = new Set(owners.map(owner => owner.userId))
  const pendingIds = new Set(users.filter(user => !user.active && !user.passwordHash && ownerIds.has(user.id)).map(user => user.id))
  return NextResponse.json({
    users: users.map(serializeUser).map(u => ({
      ...u,
      isOwner: ownerIds.has(u.id),
      pendingActivation: pendingIds.has(u.id),
      brandName: u.brandSlug ? contractBySlug.get(u.brandSlug)?.brandName ?? u.brandSlug : "Plateforme",
      brandColor: u.brandSlug ? couleurEnseigne(u.brandSlug, contractBySlug.get(u.brandSlug)?.color) : "#57534e",
      contractStatus: u.brandSlug ? contractBySlug.get(u.brandSlug)?.status ?? null : null,
    })),
  })
}

export const GET=withPlatformSession(platformGET)
