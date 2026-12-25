/**
 * Accès terrain du Mission Builder (repris de STRATEXA, décision du 16/12/2026) : tous les intervenants des missions
 * (salariés, indépendants, enquêteurs de bureaux d'étude) se connectent HORS des comptes du SaaS.
 *   1. Le responsable crée un LIEN personnel (jeton aléatoire ; seule son empreinte est en base) et le transmet.
 *   2. Le contrôleur ouvre le lien et demande un CODE à 6 chiffres (10 min, 5 essais).
 *      Sans fournisseur SMS, le code s'affiche CHEZ LE RESPONSABLE (« Codes en attente »), qui le lui dicte.
 *      Il n'est jamais renvoyé au téléphone.
 *   3. Code bon : SESSION (cookie httpOnly « bb-terrain », 14 jours), valable pour /terrain et /api/terrain seulement.
 * Un nouveau lien révoque les précédents (l'ancien téléphone est déconnecté). Le contrôleur ne voit que ses données.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { platformDb } from '@/lib/db'
import { CONDITIONS_VERSION } from './conditions'

export const TERRAIN_COOKIE = 'bb-terrain'
export const SESSION_JOURS = 14
export const CODE_MINUTES = 10
export const CODE_ESSAIS = 5
export const CODE_INTERVALLE_S = 60

export const empreinte = (s: string) => createHash('sha256').update(s).digest('hex')
export const nouveauJeton = () => randomBytes(24).toString('base64url')
export const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')
export function memeEmpreinte(a: string, b: string) {
  const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex')
  return x.length === y.length && timingSafeEqual(x, y)
}
export const jetonValide = (j: unknown): j is string => typeof j === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(j)

export class TerrainError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
export const tok = (data: Record<string, unknown> = {}) => json({ ok: true, ...data })
export const tfail = (status: number, error: string, code?: string) => json({ ok: false, error, ...(code ? { code } : {}) }, status)
export async function thandle(fn: () => Promise<Response>): Promise<Response> {
  try { return await fn() } catch (e) {
    if (e instanceof TerrainError) return tfail(e.status, e.message, e.code)
    console.error('[terrain]', e)
    return tfail(500, 'Erreur interne')
  }
}

type TableAcces = { update(a: { where: { id: string }; data: object }): Promise<unknown>; updateMany(a: { where: object; data: object }): Promise<{ count: number }> }
type AccesCode = { id: string; codeDemandeAt?: Date | null; codeHash?: string | null; codeExpireAt?: Date | null; tentatives?: number }
/** Nouveau code à dicter : un par minute au plus. Commun aux intervenants et aux régies. */
export async function preparerCode(table: TableAcces, a: AccesCode) {
  const now = Date.now()
  if (a.codeDemandeAt && now - a.codeDemandeAt.getTime() < CODE_INTERVALLE_S * 1000) throw new TerrainError(429, 'Un code vient d’être demandé : patientez une minute avant d’en demander un autre.')
  const code = nouveauCode()
  await table.update({ where: { id: a.id }, data: { codeHash: empreinte(code), codeAffiche: code, codeExpireAt: new Date(now + CODE_MINUTES * 60_000), codeDemandeAt: new Date(now), tentatives: 0 } })
}
/** Code bon : la session s'ouvre dans le cookie donné. L'essai est compté AVANT la comparaison : deux envois simultanés ne passent pas la limite. */
export async function ouvrirSession(table: TableAcces, a: AccesCode, saisi: unknown, cookie: string) {
  const code = typeof saisi === 'string' ? saisi.replace(/\s/g, '') : ''
  if (!/^\d{6}$/.test(code)) throw new TerrainError(400, 'Le code a 6 chiffres.')
  if (!a.codeHash || !a.codeExpireAt || a.codeExpireAt < new Date()) throw new TerrainError(410, 'Code expiré : demandez-en un nouveau.')
  if (!(await table.updateMany({ where: { id: a.id, tentatives: { lt: CODE_ESSAIS } }, data: { tentatives: { increment: 1 } } })).count) throw new TerrainError(429, 'Trop d’essais : demandez un nouveau code.')
  if (!memeEmpreinte(a.codeHash, empreinte(code))) { const reste = CODE_ESSAIS - (a.tentatives ?? 0) - 1; throw new TerrainError(401, reste > 0 ? `Code incorrect. Encore ${reste} essai${reste > 1 ? 's' : ''}.` : 'Code incorrect. Demandez un nouveau code.') }
  const session = nouveauJeton(), expire = new Date(Date.now() + SESSION_JOURS * 86_400_000)
  await table.update({ where: { id: a.id }, data: { codeHash: null, codeAffiche: null, codeExpireAt: null, tentatives: 0, sessionHash: empreinte(session), sessionExpireAt: expire } })
  ;(await cookies()).set(cookie, session, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && process.env.TERRAIN_COOKIE_INSECURE !== '1', path: '/', expires: expire })
}
/** Ferme la session de cet appareil ; le lien reste valable. */
export async function fermerSession(table: Pick<TableAcces, 'updateMany'>, cookie: string) {
  const store = await cookies(), raw = store.get(cookie)?.value
  if (raw && jetonValide(raw)) await table.updateMany({ where: { sessionHash: empreinte(raw) }, data: { sessionHash: null, sessionExpireAt: null } })
  store.delete(cookie)
}

export type TerrainCtx = { accesId: string; controleur: { id: string; tenantId: string; nom: string; consentementAt: Date | null; consentementVersion: string | null } }

/**
 * Contexte du contrôleur connecté. Erreurs : 401 SESSION (pas de session ou session expirée), 401 REMPLACE (un nouveau lien
 * a été créé), 403 REVOQUE (accès retiré par le responsable, ou intervenant écarté : même message, le motif d'un écart
 * reste interne), 403 CONDITIONS (si exigées).
 */
export async function terrainCtx(opts: { conditions?: boolean } = {}): Promise<TerrainCtx> {
  const raw = (await cookies()).get(TERRAIN_COOKIE)?.value
  if (!raw || !jetonValide(raw)) throw new TerrainError(401, 'Ouvrez le lien transmis par votre responsable pour vous connecter.', 'SESSION')
  const acces = await platformDb.terrainAcces.findUnique({
    where: { sessionHash: empreinte(raw) },
    select: { id: true, controleurId: true, createdAt: true, revoqueAt: true, sessionExpireAt: true, controleur: { select: { id: true, tenantId: true, nom: true, statut: true, consentementAt: true, consentementVersion: true } } },
  })
  if (!acces) throw new TerrainError(401, 'Ouvrez le lien transmis par votre responsable pour vous connecter.', 'SESSION')
  const c = acces.controleur
  if (acces.revoqueAt || c.statut === 'ECARTE') {
    if (c.statut !== 'ECARTE') {
      const plusRecent = await platformDb.terrainAcces.findFirst({ where: { tenantId: c.tenantId, controleurId: acces.controleurId, revoqueAt: null, createdAt: { gt: acces.createdAt } }, select: { id: true } })
      if (plusRecent) throw new TerrainError(401, 'Votre responsable vous a envoyé un nouveau lien : ouvrez-le pour vous reconnecter. Ce téléphone a été déconnecté.', 'REMPLACE')
    }
    throw new TerrainError(403, 'Votre accès a été retiré par votre responsable. Contactez-le si vous pensez que c’est une erreur.', 'REVOQUE')
  }
  if (!acces.sessionExpireAt || acces.sessionExpireAt < new Date()) throw new TerrainError(401, 'Votre session a expiré : ouvrez de nouveau le lien transmis par votre responsable.', 'SESSION')
  if (opts.conditions !== false && (!c.consentementAt || c.consentementVersion !== CONDITIONS_VERSION)) throw new TerrainError(403, 'Acceptez d’abord les conditions d’utilisation.', 'CONDITIONS')
  return { accesId: acces.id, controleur: { id: c.id, tenantId: c.tenantId, nom: c.nom, consentementAt: c.consentementAt, consentementVersion: c.consentementVersion } }
}

/** Identité dans les journaux : jamais le téléphone. */
export const auteurTerrain = (controleurId: string) => `controleur:${controleurId}`

/** Journal d'audit de l'enseigne (append-only) pour une action du terrain. */
export async function journalTerrain(tenantId: string, controleurId: string, nom: string, action: string, after: Record<string, unknown> = {}) {
  await platformDb.tenantDataAudit.create({ data: { tenantId, actorId: auteurTerrain(controleurId), actorName: nom, entityType: 'TERRAIN_CONTROLEUR', entityId: controleurId, action, before: {}, after: after as object } })
}
