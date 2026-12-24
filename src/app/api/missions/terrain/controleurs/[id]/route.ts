/** PATCH : modification d'un intervenant (coordonnées, disponibilité, statut ; écarter exige un motif). Version attendue. */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { cleTelephone, controleurPatchSchema, normaliserTelephone } from '@/lib/terrain/vivier'
import { lieuxIntervenant } from '@/lib/terrain/lieux'
import { controleurDto, journal, ko, lireControleurs, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const PATCH = withMatrix(withTenantErrors(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await pilote(), { id } = await ctx.params
  const p = controleurPatchSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return ko(400, p.error.issues.map(i => i.message).join(' · '))
  const avant = await platformDb.terrainControleur.findFirst({ where: { tenantId: actor.tenantId, id } })
  if (!avant) return ko(404, 'Intervenant introuvable.')
  if (avant.version !== p.data.version) return ko(409, 'Cette fiche a été modifiée entre-temps. Rechargez-la.')
  const { version, telephone, indisponibleJusquA, governorateCode, delegationCode, zonesCodes, ...reste } = p.data
  const data: Record<string, unknown> = { ...reste }
  if (telephone !== undefined) {
    const tel = normaliserTelephone(telephone)!, k = cleTelephone(tel)!
    const pris = await platformDb.terrainControleur.findFirst({ where: { tenantId: actor.tenantId, telephoneCle: k, id: { not: id } }, select: { nom: true } })
    if (pris) return ko(409, `Ce téléphone est déjà dans votre vivier : ${pris.nom}.`)
    data.telephone = tel; data.telephoneCle = k
  }
  // Lieux par code (R4b) : un seul champ changé suffit à tout recalculer à partir de la fiche.
  if (governorateCode !== undefined || delegationCode !== undefined || zonesCodes !== undefined) {
    const gouv = governorateCode ?? avant.governorateCode
    if (!gouv) return ko(400, 'Gouvernorat requis.')
    const deleg = delegationCode !== undefined ? delegationCode : governorateCode !== undefined && governorateCode !== avant.governorateCode ? null : avant.delegationCode
    Object.assign(data, await lieuxIntervenant({ governorateCode: gouv, delegationCode: deleg, zonesCodes: zonesCodes ?? (Array.isArray(avant.zonesCodes) ? avant.zonesCodes as string[] : []) }, actor.tenantId))
  }
  if (indisponibleJusquA !== undefined) data.indisponibleJusquA = indisponibleJusquA ? new Date(indisponibleJusquA + 'T00:00:00Z') : null
  if (reste.statut && reste.statut !== 'ECARTE') data.motifEcart = null
  const r = await platformDb.terrainControleur.updateMany({ where: { tenantId: actor.tenantId, id, version }, data: { ...data, version: { increment: 1 } } })
  if (r.count !== 1) return ko(409, 'Cette fiche a été modifiée entre-temps. Rechargez-la.')
  // Écarté : toutes ses sessions terrain sont fermées immédiatement.
  if (reste.statut === 'ECARTE') await platformDb.terrainAcces.updateMany({ where: { tenantId: actor.tenantId, controleurId: id, revoqueAt: null }, data: { revoqueAt: new Date(), sessionExpireAt: null, codeHash: null, codeAffiche: null, codeExpireAt: null } })
  await journal(actor.tenantId, actor, 'TERRAIN_CONTROLEUR', id, reste.statut === 'ECARTE' ? 'ECART' : 'MODIFICATION', { statut: avant.statut, nom: avant.nom }, { ...Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'telephoneCle')), telephone: data.telephone ? 'modifié' : undefined })
  const [row] = await lireControleurs(actor.tenantId, { id })
  return ok({ controleur: controleurDto(row) })
}))
