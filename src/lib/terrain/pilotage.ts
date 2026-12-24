/** Côté pilotage (comptes du SaaS) : gestion du vivier, des accès terrain, des liens d'inscription et des bureaux. */
import { NextResponse } from 'next/server'
import { platformDb } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { missionActor, managesCampaigns } from '@/lib/missions-v2/access'
import { TenantScopeError } from '@/lib/tenant/prisma-scope'
import { masquer } from './vivier'

export const nostore = { 'Cache-Control': 'private, no-store' }
export const ok = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: nostore })
export const ko = (status: number, error: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status, headers: nostore })

/** Le vivier contient des données personnelles : réservé au pilotage des missions (Missions / Administrer). */
export async function pilote() {
  const actor = missionActor(await getSessionUser())
  if (!managesCampaigns(actor)) throw new TenantScopeError('Le pilotage des missions (Missions / Administrer) est requis pour gérer les intervenants terrain.')
  return actor
}

export async function journal(tenantId: string, actor: { id: string; name: string }, entityType: string, entityId: string, action: string, before: unknown, after: unknown) {
  await platformDb.tenantDataAudit.create({ data: { tenantId, actorId: actor.id, actorName: actor.name, entityType, entityId, action, before: (before ?? {}) as object, after: (after ?? {}) as object } })
}

/**
 * Adresse publique des liens transmis (accès terrain, inscription). Source de vérité : BLACK_BARIL_PUBLIC_URL (à défaut
 * REPORT_EMAIL_PUBLIC_URL, déjà configurée pour les rapports). Sans configuration : l'adresse de la requête, avec le
 * protocole annoncé par le proxy. On ne lit JAMAIS X-Forwarded-Host : un client peut le falsifier et faire pointer
 * le lien vers un autre domaine.
 */
export function urlBase(req: Request): string {
  for (const v of [process.env.BLACK_BARIL_PUBLIC_URL, process.env.REPORT_EMAIL_PUBLIC_URL]) {
    try { if (v) { const u = new URL(v); if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin } } catch { /* valeur invalide : suivante */ }
  }
  const u = new URL(req.url), proto = req.headers.get('x-forwarded-proto')
  return `${proto === 'https' || proto === 'http' ? proto : u.protocol.replace(':', '')}://${u.host}`
}

type LigneControleur = Awaited<ReturnType<typeof lireControleurs>>[number]
export async function lireControleurs(tenantId: string, where: Record<string, unknown> = {}) {
  return platformDb.terrainControleur.findMany({
    where: { tenantId, ...where }, orderBy: [{ statut: 'asc' }, { nom: 'asc' }], take: 500,
    include: { bureau: { select: { id: true, nom: true } }, lienInscription: { select: { libelle: true } }, acces: { where: { revoqueAt: null }, select: { id: true, createdAt: true, sessionExpireAt: true, codeExpireAt: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
  })
}
export function controleurDto(c: LigneControleur) {
  const a = c.acces[0], now = Date.now()
  return {
    id: c.id, version: c.version, nom: c.nom, telephone: c.telephone, telephoneMasque: masquer(c.telephone),
    // Lieux par code (R4b) : l'écran affiche les noms de l'enseigne ; les anciens noms servent de secours.
    governorateCode: c.governorateCode, delegationCode: c.delegationCode, zonesCodes: Array.isArray(c.zonesCodes) ? c.zonesCodes as string[] : [],
    gouvernorat: c.gouvernorat, delegation: c.delegation, source: c.source, origine: c.origine, statut: c.statut, motifEcart: c.motifEcart, aAppeler: c.aAppeler,
    disponible: c.disponible, indisponibleJusquA: c.indisponibleJusquA?.toISOString().slice(0, 10) ?? null, notes: c.notes,
    bureau: c.bureau, lienInscription: c.lienInscription?.libelle ?? null,
    conditionsAcceptees: !!c.consentementAt, consentementVersion: c.consentementVersion,
    acces: a ? { creeLe: a.createdAt.toISOString(), connecte: !!a.sessionExpireAt && a.sessionExpireAt.getTime() > now, codeEnAttente: !!a.codeExpireAt && a.codeExpireAt.getTime() > now } : null,
    creeLe: c.createdAt.toISOString(),
  }
}
