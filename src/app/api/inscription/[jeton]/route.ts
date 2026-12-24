/**
 * Page publique d'inscription au vivier. GET : texte, enseigne et lieux (noms choisis par l'enseigne). POST : inscription « À l'essai, à appeler ».
 * Réponse identique si le téléphone figure déjà au vivier : la page ne révèle pas qui y est inscrit.
 */
import { platformDb } from '@/lib/db'
import { lieuxIntervenant } from '@/lib/terrain/lieux'
import { INSCRIPTIONS_PAR_LIEN_JOUR, empreinteJeton, inscriptionSchema, lienUtilisable, texteInscription } from '@/lib/terrain/inscription'
import { jetonValide, tfail, thandle, tok } from '@/lib/terrain/session'
import { cleTelephone, normaliserTelephone } from '@/lib/terrain/vivier'
import { reconnaisseurLieux } from '@/lib/territoire/referentiel'
import { LieuInconnuError } from '@/lib/territoire/rattacher'

export const dynamic = 'force-dynamic'

async function lien(jeton: string) {
  if (!jetonValide(jeton)) return null
  const l = await platformDb.terrainLienInscription.findUnique({ where: { jetonHash: empreinteJeton(jeton) }, select: { id: true, tenantId: true, actif: true, expireAt: true, canal: true } })
  return lienUtilisable(l) ? l : null
}

export async function GET(_req: Request, ctx: { params: Promise<{ jeton: string }> }) {
  return thandle(async () => {
    const l = await lien((await ctx.params).jeton)
    if (!l) return tfail(404, 'Ce lien d’inscription n’est plus valable.')
    const [enseigne, r] = await Promise.all([platformDb.brand.findUnique({ where: { id: l.tenantId }, select: { name: true } }), reconnaisseurLieux(l.tenantId)])
    const lieux = r.lieux.map(x => ({ code: x.code, niveau: x.niveau, parentCode: x.parentCode, nom: r.nom(x.code)! }))
    return tok({ enseigne: enseigne?.name ?? '', sections: texteInscription(enseigne?.name ?? 'L’enseigne'), lieux })
  })
}

export async function POST(req: Request, ctx: { params: Promise<{ jeton: string }> }) {
  return thandle(async () => {
    const l = await lien((await ctx.params).jeton)
    if (!l) return tfail(404, 'Ce lien d’inscription n’est plus valable.')
    const p = inscriptionSchema.safeParse(await req.json().catch(() => null))
    if (!p.success) return tfail(400, p.error.issues.map(i => i.message).join(' · '))
    const merci = tok({ message: 'Votre inscription est enregistrée : l’enseigne vous appellera pour vous proposer des missions.' })
    if (p.data.site) return merci // robot
    const tel = normaliserTelephone(p.data.telephone)
    if (!tel) return tfail(400, 'Téléphone tunisien à 8 chiffres attendu.')
    const depuis = new Date(Date.now() - 86_400_000)
    if (await platformDb.terrainControleur.count({ where: { tenantId: l.tenantId, lienInscriptionId: l.id, createdAt: { gte: depuis } } }) >= INSCRIPTIONS_PAR_LIEN_JOUR) return tfail(429, 'Trop d’inscriptions aujourd’hui sur ce lien. Réessayez demain.')
    const k = cleTelephone(tel)!
    if (await platformDb.terrainControleur.findFirst({ where: { tenantId: l.tenantId, telephoneCle: k }, select: { id: true } })) return merci
    // Lieux vérifiés (délégation dans le gouvernorat) ; une valeur hors référentiel est refusée sans rien enregistrer.
    let lieux
    try { lieux = await lieuxIntervenant({ governorateCode: p.data.governorateCode, delegationCode: p.data.delegationCode ?? null, zonesCodes: p.data.zonesCodes }, l.tenantId) }
    catch (e) { if (e instanceof LieuInconnuError) return tfail(400, 'Choisissez votre gouvernorat et votre délégation dans les listes.'); throw e }
    const c = await platformDb.terrainControleur.create({ data: {
      tenantId: l.tenantId, lienInscriptionId: l.id, nom: p.data.nom, telephone: tel, telephoneCle: k, ...lieux,
      source: 'INDEPENDANT', origine: 'INSCRIPTION', statut: 'ESSAI', aAppeler: true, createdBy: 'inscription:' + l.id,
    } }).catch(() => null)
    if (c) await platformDb.tenantDataAudit.create({ data: { tenantId: l.tenantId, actorId: 'inscription:' + l.id, actorName: 'Lien d’inscription', entityType: 'TERRAIN_CONTROLEUR', entityId: c.id, action: 'INSCRIPTION', before: {}, after: { canal: l.canal } } })
    return merci
  })
}
