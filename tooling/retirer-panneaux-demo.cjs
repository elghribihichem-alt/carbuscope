// Affichage : retire les 10 supports inventés (jeu de démonstration de prisma/seed-media.ts). Décision de l'utilisateur,
// 23/12/2026 : on garde uniquement le référentiel Vista Outdoor (MediaUrbanReference, jamais touché par ce script).
//   node tooling/retirer-panneaux-demo.cjs              essai : montre tout ce qui partirait, n'écrit rien
//   node tooling/retirer-panneaux-demo.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Retirés : ces supports et leurs faces, leurs propriétaires fictifs restés sans support, les personnalisations de ces faces,
// les simulations et scénarios dont TOUTES les faces sont inventées. Un scénario mixte garde ses vraies faces.
// Un support ajouté depuis par quelqu'un (autre code) n'est pas touché.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const appliquer = process.argv.includes('--appliquer')
const CODES = ['PAN-TUN-001', 'PAN-TUN-002', 'PAN-TUN-003', 'PAN-TUN-004', 'PAN-SFX-001', 'PAN-SFX-002', 'PAN-SFX-003', 'PAN-SOS-001', 'PAN-SOS-002', 'PAN-SOS-003']
const facesDe = s => (Array.isArray(s.selections) ? s.selections : []).map(x => x?.faceId).filter(x => typeof x === 'string')
;(async () => {
  await db.$transaction(async tx => {
    const supports = await tx.mediaPanel.findMany({ where: { code: { in: CODES } }, include: { faces: true, owner: true }, orderBy: { code: 'asc' } })
    const autres = await tx.mediaPanel.findMany({ where: { code: { notIn: CODES } }, select: { code: true, name: true } })
    const vista = (await tx.$queryRaw`SELECT count(*)::int AS n FROM "MediaUrbanReference"`)[0].n
    if (!supports.length) return console.log(`Aucun support inventé en base. Référentiel Vista : ${vista} supports.`)
    const faces = new Set(supports.flatMap(p => p.faces.map(f => f.id))), ids = supports.map(p => p.id)
    const proprietaires = (await tx.mediaOwner.findMany({ where: { id: { in: [...new Set(supports.map(p => p.ownerId))] } }, include: { panels: { select: { id: true } } } })).filter(o => o.panels.every(p => ids.includes(p.id)))
    const orphelins = await tx.mediaOwner.findMany({ where: { panels: { none: {} } } })
    const simulations = (await tx.mediaSimulation.findMany({ include: { shareLinks: true } })).map(s => ({ s, toutes: facesDe(s), fausses: facesDe(s).filter(f => faces.has(f)) })).filter(x => x.fausses.length)
    const retirees = simulations.filter(x => x.fausses.length === x.toutes.length), allegees = simulations.filter(x => x.fausses.length < x.toutes.length)
    const perso = await tx.tenantCatalogValue.findMany({ where: { entityType: 'MEDIA_FACE', entityId: { in: [...faces] } } })
    console.log(`À retirer : ${supports.length} supports, ${faces.size} faces`)
    for (const p of supports) console.log(`   ${p.code} · ${p.name} · ${p.owner.name} · ${p.faces.length} faces`)
    console.log(`Propriétaires fictifs restés sans support : ${proprietaires.map(o => o.name).join(', ') || 'aucun'}`)
    console.log(`Simulations et scénarios entièrement inventés, retirés : ${retirees.map(x => `« ${x.s.name} » (${x.toutes.length} faces, ${x.s.shareLinks.length} lien)`).join(', ') || 'aucun'}`)
    console.log(`Scénarios allégés : ${allegees.map(x => `« ${x.s.name} » (${x.fausses.length} faces sur ${x.toutes.length})`).join(', ') || 'aucun'}`)
    console.log(`Personnalisations de ces faces : ${perso.length}`)
    console.log(`\nGardés : ${vista} supports Vista${autres.length ? `, et ${autres.length} autre(s) support(s) à examiner : ${autres.map(p => p.code).join(', ')}` : ''}${orphelins.length ? ` ; propriétaire(s) sans support : ${orphelins.map(o => o.name).join(', ')}` : ''}`)
    if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    const copie = `local-recovery/panneaux-demo-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true })
    fs.writeFileSync(copie, JSON.stringify({ supports, proprietaires, simulations: simulations.map(x => x.s), perso }, null, 1))
    for (const x of allegees) {
      const params = x.s.params && typeof x.s.params === 'object' && Array.isArray(x.s.params.budgets) ? { ...x.s.params, budgets: x.s.params.budgets.filter(b => !faces.has(b?.faceId)) } : x.s.params
      await tx.mediaSimulation.update({ where: { id: x.s.id }, data: { selections: x.s.selections.filter(f => !faces.has(f?.faceId)), params, results: undefined } })
    }
    await tx.mediaSimulation.deleteMany({ where: { id: { in: retirees.map(x => x.s.id) } } })
    await tx.tenantCatalogValue.deleteMany({ where: { entityType: 'MEDIA_FACE', entityId: { in: [...faces] } } })
    await tx.mediaPanel.deleteMany({ where: { id: { in: ids } } })
    await tx.mediaOwner.deleteMany({ where: { id: { in: proprietaires.map(o => o.id) } } })
    console.log(`\nAppliqué. Supports restants hors Vista : ${await tx.mediaPanel.count()}. Copie : ${copie}\nRedémarrer le serveur pour vider son cache.`)
  }, { timeout: 60000 })
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
