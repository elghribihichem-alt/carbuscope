// Retire les intervenants d'essai de Missions terrain chez Agil : ceux dont le nom commence par « TEST ». Leurs accès partent avec eux.
//   node tooling/retirer-tests-missions.cjs              essai : montre tout, n'écrit rien
//   node tooling/retirer-tests-missions.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Un intervenant affecté à une mission arrête tout. (Les bureaux, liens et modèles d'essai de décembre ont été retirés le 25/12/2026.)
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
;(async () => {
  await db.$transaction(async tx => {
    const { id: tenantId, name } = await tx.brand.findUniqueOrThrow({ where: { slug: 'agil' }, select: { id: true, name: true } })
    const cible = { where: { tenantId, nom: { startsWith: 'TEST ' } } }, lignes = await tx.terrainControleur.findMany({ ...cible, include: { acces: true } }), ids = lignes.map(l => l.id)
    console.log(`${name} · intervenants d’essai : ${lignes.length || 'aucun'}`); for (const l of lignes) console.log(`   ${l.nom}`)
    if (!lignes.length) return
    if (await tx.terrainAffectation.count({ where: { tenantId, controleurId: { in: ids } } })) throw new Error('Un intervenant d’essai est affecté à une mission : rien n’est retiré.')
    if (!appliquer) return console.log('Essai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    const copie = `local-recovery/tests-missions-${Date.now()}.json`; fs.writeFileSync(copie, JSON.stringify(lignes, null, 1))
    await tx.terrainAcces.deleteMany({ where: { tenantId, controleurId: { in: ids } } })
    console.log(`Retirés : ${(await tx.terrainControleur.deleteMany({ where: { tenantId, id: { in: ids } } })).count}. Copie : ${copie}`)
  })
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
