/**
 * PUT { nom, attendu } : le nom que l'enseigne affiche pour ce lieu. `attendu` est le nom de l'enseigne lu avant la
 * modification (null s'il n'y en avait pas) : si quelqu'un l'a changé entre-temps, 409.
 * DELETE ?attendu= : retour au nom par défaut.
 * Refusé : un nom porté par un autre lieu du même gouvernorat (ou par un autre gouvernorat), ou qui désigne déjà un autre
 * lieu (variante reconnue), car l'import et la recherche ne sauraient plus lequel choisir.
 * Droit « Paramètres · Administrer » (matrix-routes). Chaque changement est inscrit au journal de l'enseigne.
 */
import { NextResponse } from 'next/server'
import { platformDb } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { cleLieu, nettoyerNomLieu } from '@/lib/territoire/cle'
import { invaliderNomsLieux, nomsEnseigne, referentielTerritorial } from '@/lib/territoire/referentiel'

export const dynamic = 'force-dynamic'
const ko = (status: number, error: string) => NextResponse.json({ error }, { status })

async function contexte(params: Promise<{ code: string }>) {
  const actor = await getSessionUser()
  if (!actor?.tenantId || actor.role === 'SUPER_ADMIN') return { erreur: ko(403, 'Une session d’administration de l’enseigne est requise.') }
  const { code } = await params, ref = await referentielTerritorial(), lieu = ref.parCode.get(code)
  if (!lieu) return { erreur: ko(404, 'Lieu inconnu du référentiel.') }
  return { actor: { id: actor.id, name: actor.name, tenantId: actor.tenantId }, lieu, ref }
}

export const PUT = withMatrix(async (req: Request, ctx: { params: Promise<{ code: string }> }) => {
  const c = await contexte(ctx.params); if ('erreur' in c) return c.erreur
  const { actor, lieu, ref } = c
  const body = await req.json().catch(() => null) as { nom?: unknown; attendu?: unknown } | null
  const nom = typeof body?.nom === 'string' ? nettoyerNomLieu(body.nom) : null
  if (!nom) return ko(400, 'Le nom doit compter de 2 à 80 caractères.')
  if (body?.attendu !== null && typeof body?.attendu !== 'string') return ko(400, 'Valeur attendue manquante : rechargez la page.')
  const ens = await nomsEnseigne(actor.tenantId), k = cleLieu(nom)
  // Unicité parmi les lieux de même niveau et de même gouvernorat (pour les gouvernorats : entre gouvernorats).
  const voisin = ref.lieux.find(l => l.code !== lieu.code && l.niveau === lieu.niveau && l.parentCode === lieu.parentCode && cleLieu(ens.noms.get(l.code) ?? l.nomDefaut) === k)
  if (voisin) return ko(409, `« ${nom} » est déjà le nom affiché de ${ens.noms.get(voisin.code)} : deux lieux ne peuvent pas porter le même nom.`)
  const autre = [...(ref.parCle.get(k) ?? [])].map(x => ref.parCode.get(x)!).find(l => l.code !== lieu.code && l.niveau === lieu.niveau && l.parentCode === lieu.parentCode)
  if (autre) return ko(409, `« ${nom} » désigne déjà ${ens.noms.get(autre.code)} : l’import et la recherche ne sauraient plus lequel choisir.`)
  const resultat = await platformDb.$transaction(async tx => {
    const avant = await tx.territoireNomEnseigne.findUnique({ where: { tenantId_code: { tenantId: actor.tenantId, code: lieu.code } } })
    if ((avant?.nom ?? null) !== body!.attendu) return 'CONFLIT' as const
    if (nom === lieu.nomDefaut) {   // identique au nom par défaut : rien à garder
      if (avant) await tx.territoireNomEnseigne.delete({ where: { tenantId_code: { tenantId: actor.tenantId, code: lieu.code } } })
    } else await tx.territoireNomEnseigne.upsert({
      where: { tenantId_code: { tenantId: actor.tenantId, code: lieu.code } },
      create: { tenantId: actor.tenantId, code: lieu.code, nom, updatedBy: actor.id },
      update: { nom, updatedBy: actor.id, updatedAt: new Date() },
    })
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: 'TERRITOIRE_NOM', entityId: lieu.code, action: 'UPDATE', before: { nom: avant?.nom ?? lieu.nomDefaut, personnalise: !!avant }, after: { nom, personnalise: nom !== lieu.nomDefaut } } })
    return 'OK' as const
  })
  if (resultat === 'CONFLIT') return ko(409, 'Ce nom a été modifié entre-temps. Rechargez la page.')
  invaliderNomsLieux(actor.tenantId)
  return NextResponse.json({ ok: true, nom, personnalise: nom !== lieu.nomDefaut })
})

export const DELETE = withMatrix(async (req: Request, ctx: { params: Promise<{ code: string }> }) => {
  const c = await contexte(ctx.params); if ('erreur' in c) return c.erreur
  const { actor, lieu } = c, attendu = new URL(req.url).searchParams.get('attendu')
  const resultat = await platformDb.$transaction(async tx => {
    const avant = await tx.territoireNomEnseigne.findUnique({ where: { tenantId_code: { tenantId: actor.tenantId, code: lieu.code } } })
    if (!avant) return 'RIEN' as const
    if (avant.nom !== attendu) return 'CONFLIT' as const
    await tx.territoireNomEnseigne.delete({ where: { tenantId_code: { tenantId: actor.tenantId, code: lieu.code } } })
    await tx.tenantDataAudit.create({ data: { tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, entityType: 'TERRITOIRE_NOM', entityId: lieu.code, action: 'DELETE', before: { nom: avant.nom, personnalise: true }, after: { nom: lieu.nomDefaut, personnalise: false } } })
    return 'OK' as const
  })
  if (resultat === 'CONFLIT') return ko(409, 'Ce nom a été modifié entre-temps. Rechargez la page.')
  invaliderNomsLieux(actor.tenantId)
  return NextResponse.json({ ok: true, nom: lieu.nomDefaut, personnalise: false })
})
