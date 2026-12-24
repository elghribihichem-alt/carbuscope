/**
 * GET : modèle Excel du vivier. POST (multipart : fichier, mode = apercu | enregistrer, source = SALARIE | INDEPENDANT) :
 * aperçu ligne par ligne, puis enregistrement des seules lignes valides. Le serveur revalide tout à chaque appel.
 */
import { platformDb } from '@/lib/db'
import { lieuxIntervenant } from '@/lib/terrain/lieux'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { cleTelephone } from '@/lib/terrain/vivier'
import { reconnaisseurLieux } from '@/lib/territoire/referentiel'
import { ImportErreur, analyser, lireFichier, modeleXlsx, resume } from '@/lib/terrain/vivier-import'
import { journal, ko, nostore, ok, pilote } from '@/lib/terrain/pilotage'

export const dynamic = 'force-dynamic'

export const GET = withMatrix(withTenantErrors(async () => {
  const actor = await pilote()
  // Feuille « Lieux » : les noms de l'enseigne, gouvernorats puis délégations, triés.
  const r = await reconnaisseurLieux(actor.tenantId), tri = (a: string, b: string) => a.localeCompare(b, 'fr')
  const gouvs = r.lieux.filter(l => l.niveau === 'GOUVERNORAT').map(g => ({ code: g.code, gouvernorat: r.nom(g.code)! })).sort((a, b) => tri(a.gouvernorat, b.gouvernorat))
  const buf = modeleXlsx(gouvs.map(g => ({ gouvernorat: g.gouvernorat, delegations: r.lieux.filter(l => l.parentCode === g.code).map(l => r.nom(l.code)!).sort(tri) })))
  return new Response(new Uint8Array(buf), { headers: { ...nostore, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="modele-intervenants-terrain.xlsx"' } })
}))

export const POST = withMatrix(withTenantErrors(async (req: Request) => {
  const actor = await pilote()
  const form = await req.formData().catch(() => null)
  const fichier = form?.get('fichier'), mode = form?.get('mode'), source = form?.get('source')
  if (!(fichier instanceof File)) return ko(400, 'Joignez un fichier Excel (.xlsx) ou CSV.')
  if (mode !== 'apercu' && mode !== 'enregistrer') return ko(400, 'Mode attendu : apercu ou enregistrer.')
  if (source !== 'SALARIE' && source !== 'INDEPENDANT') return ko(400, 'Indiquez s’il s’agit de salariés de l’enseigne ou d’indépendants.')
  try {
    const brut = lireFichier(Buffer.from(await fichier.arrayBuffer()), fichier.name)
    const existants = await platformDb.terrainControleur.findMany({ where: { tenantId: actor.tenantId }, select: { telephone: true, nom: true } })
    const { lignes, colonnesIgnorees } = analyser(brut, await reconnaisseurLieux(actor.tenantId), existants)
    const bilan = resume(lignes)
    if (mode === 'apercu') return ok({ lignes, colonnesIgnorees, resume: bilan })
    const aCreer = lignes.filter(l => l.statut === 'OK')
    if (!aCreer.length) return ko(400, 'Aucune ligne valide à enregistrer.', { resume: bilan })
    const codes = await Promise.all(aCreer.map(l => lieuxIntervenant({ governorateCode: l.governorateCode!, delegationCode: l.delegationCode, zonesCodes: l.zonesCodes }, actor.tenantId)))
    const r = await platformDb.terrainControleur.createMany({ skipDuplicates: true, data: aCreer.map((l, i) => ({
      tenantId: actor.tenantId, nom: l.nom, telephone: l.telephone, telephoneCle: cleTelephone(l.telephone)!,
      ...codes[i], source, origine: 'IMPORT', statut: source === 'SALARIE' ? 'ACTIF' : 'ESSAI', notes: l.notes, createdBy: actor.id,
    })) })
    await journal(actor.tenantId, actor, 'TERRAIN_CONTROLEUR', 'import', 'IMPORT', {}, { fichier: fichier.name.slice(0, 120), source, enregistres: r.count, ...bilan })
    return ok({ enregistres: r.count, resume: bilan })
  } catch (e) {
    if (e instanceof ImportErreur) return ko(400, e.message)
    throw e
  }
}))
