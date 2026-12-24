/** GET : vivier de l'enseigne et bureaux (les lieux viennent de /api/geography/lieux) · POST : ajout d'un intervenant. */
import { platformDb } from '@/lib/db'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { cleTelephone, controleurCreateSchema, normaliserTelephone } from '@/lib/terrain/vivier'
import { lieuxIntervenant } from '@/lib/terrain/lieux'
import { controleurDto, journal, ko, lireControleurs, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await pilote()
  const [controleurs, bureaux] = await Promise.all([
    lireControleurs(actor.tenantId),
    platformDb.terrainBureau.findMany({ where: { tenantId: actor.tenantId }, orderBy: { nom: 'asc' }, select: { id: true, nom: true, actif: true, contactNom: true, contactTel: true, contactEmail: true, zonesCodes: true, primeJourMillimes: true, prixQuestionnaireMillimes: true, notes: true, version: true } }),
  ])
  return ok({ controleurs: controleurs.map(controleurDto), bureaux })
}))

export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await pilote()
  const p = controleurCreateSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return ko(400, p.error.issues.map(i => i.message).join(' · '))
  const d = p.data, telephone = normaliserTelephone(d.telephone)!, telephoneCle = cleTelephone(telephone)!
  const lieux = await lieuxIntervenant(d, actor.tenantId)
  if (d.bureauId && !(await platformDb.terrainBureau.findFirst({ where: { tenantId: actor.tenantId, id: d.bureauId, actif: true }, select: { id: true } }))) return ko(400, 'Bureau d’étude introuvable ou inactif.')
  const deja = await platformDb.terrainControleur.findFirst({ where: { tenantId: actor.tenantId, telephoneCle }, select: { nom: true } })
  if (deja) return ko(409, `Ce téléphone est déjà dans votre vivier : ${deja.nom}.`)
  const c = await platformDb.terrainControleur.create({ data: {
    tenantId: actor.tenantId, nom: d.nom, telephone, telephoneCle, ...lieux, source: d.source, bureauId: d.bureauId ?? null,
    origine: d.source === 'BUREAU' ? 'BUREAU' : 'SAISIE', statut: d.source === 'SALARIE' ? 'ACTIF' : 'ESSAI', notes: d.notes ?? null, createdBy: actor.id,
  } })
  await journal(actor.tenantId, actor, 'TERRAIN_CONTROLEUR', c.id, 'CREATION', {}, { nom: c.nom, source: c.source, governorateCode: c.governorateCode })
  const [row] = await lireControleurs(actor.tenantId, { id: c.id })
  return ok({ controleur: controleurDto(row) }, 201)
}))
