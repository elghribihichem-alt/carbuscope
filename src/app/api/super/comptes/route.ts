import {withPlatformSession} from '@/lib/tenant/route-errors'
// Super Administration — ③ Comptes & personnel : vue consolidée par enseigne,
// onboarding de nouveaux comptes, activation/désactivation et rôles, audités.
import { NextResponse } from "next/server"
import { platformDb as db } from "@/lib/db"
import { serializeCompte } from "@/lib/sa-server"
import { getSessionUser } from "@/lib/auth"
import { logPlatformChange } from "@/lib/platform-onboarding"

export const dynamic = "force-dynamic"

async function platformGET() {
  const [users, brands, saasSlugs] = await Promise.all([
    db.user.findMany({ orderBy: [{ brandSlug: "asc" }, { createdAt: "asc" }] }),
    db.brand.findMany({ select: { slug: true, name: true } }),
    db.saasContract.findMany({ select: { brandSlug: true, status: true } }),
  ])
  const brandName = new Map(brands.map(b => [b.slug, b.name]))
  const contratsActifs = new Set(saasSlugs.filter(c => c.status === "ACTIF").map(c => c.brandSlug))
  const comptes = users.map(u => serializeCompte(u, u.brandSlug ? brandName.get(u.brandSlug) ?? u.brandSlug : "CarbuScope (éditeur)"))
  return NextResponse.json({
    comptes,
    parEnseigne: Array.from(new Set(users.map(u => u.brandSlug ?? "carbuscope"))).map(slug => {
      const list = comptes.filter(c => (c.brandSlug ?? "carbuscope") === slug)
      return {
        slug: slug === "carbuscope" ? null : slug,
        nom: slug === "carbuscope" ? "CarbuScope (équipe éditeur)" : brandName.get(slug) ?? slug,
        clientSaaS: slug === "carbuscope" ? null : contratsActifs.has(slug) ? "ACTIF" : "HORS_CONTRAT",
        total: list.length,
        actifs: list.filter(c => c.active).length,
      }
    }),
  })
}

async function platformPOST() {
  return NextResponse.json({ error: 'La création d’un compte garant passe par Enseignes et contrats → Créer une enseigne.' }, { status: 410 })
}

async function platformPATCH(request: Request) {
  const id = new URL(request.url).searchParams.get('id')
  const body = await request.json().catch(() => null)
  if (!id || body?.resetTotp !== true || Object.keys(body).length !== 1) {
    return NextResponse.json({ error: 'Seule la réinitialisation de la 2FA est disponible ici.' }, { status: 400 })
  }
  const actor = (await getSessionUser())!
  return db.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id }, include: { tenant: { select: { id: true, slug: true } } } })
    if (!user) return NextResponse.json({ error: 'Compte introuvable.' }, { status: 404 })
    if (user.role === 'SUPER_ADMIN' || !user.tenant) return NextResponse.json({ error: 'La récupération des comptes plateforme suit une procédure dédiée.' }, { status: 403 })
    const changed = await tx.user.updateMany({ where: { id, totpEnabled: true }, data: { totpEnabled: false, totpSecret: null } })
    if (!changed.count) return NextResponse.json({ error: 'La 2FA est déjà désactivée.' }, { status: 409 })
    await logPlatformChange(tx, actor, user.tenant, 'RESET_2FA', 'USER', id, { totpEnabled: true }, { totpEnabled: false }, '2FA du compte réinitialisée.')
    return NextResponse.json({ compte: serializeCompte({ ...user, totpEnabled: false }) })
  })
}

export const GET=withPlatformSession(platformGET)

export const POST=withPlatformSession(platformPOST)

export const PATCH=withPlatformSession(platformPATCH)
