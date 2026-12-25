// Retire les fiches d'essai de Missions terrain chez Agil (décision de l'utilisateur, 25/12/2026).
//   node tooling/retirer-tests-missions.cjs              essai : montre tout, n'écrit rien
//   node tooling/retirer-tests-missions.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Seulement les cinq intervenants dont le nom commence par « TEST » (leurs liens d'accès partent avec eux) et les deux modèles de
// formulaire d'essai. Un nombre différent, ou un intervenant affecté à une mission, arrête tout. Le reste est montré, jamais touché.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
const MODELES = ['Recette — contrôle court révisé', 'Pilote visuel — accueil'], INTERVENANTS = 5, essai = t => /^\s*TEST\b/i.test(t ?? '')
;(async () => {
  await db.$transaction(async tx => {
    const enseigne = await tx.brand.findUniqueOrThrow({ where: { slug: 'agil' }, select: { id: true, name: true } }), tenantId = enseigne.id
    const tous = await tx.terrainControleur.findMany({ where: { tenantId }, include: { acces: true, _count: { select: { affectations: true } } }, orderBy: { nom: 'asc' } }), tests = tous.filter(c => essai(c.nom))
    const formulaires = await tx.tenantCatalogValue.findMany({ where: { tenantId, entityType: 'MISSION_TEMPLATE' }, orderBy: { createdAt: 'asc' } }), modeles = formulaires.filter(f => MODELES.includes(f.values?.name))
    console.log(`${enseigne.name} · intervenants d’essai : ${tests.length} (attendu ${INTERVENANTS})`)
    for (const c of tests) console.log(`   ${c.nom} · ${c.statut} · ${c.acces.length} accès · ${c._count.affectations} affectation(s)`)
    console.log(`Intervenants gardés : ${tous.length - tests.length}`)
    console.log(`Modèles d’essai : ${modeles.length} (attendu ${MODELES.length})`)
    for (const f of modeles) console.log(`   ${f.values.name} · ${f.values.questions?.length ?? 0} question(s)`)
    console.log(`Modèles gardés : ${formulaires.length - modeles.length}`)
    for (const f of formulaires.filter(f => !modeles.includes(f))) console.log(`   ${f.values?.name}`)
    const [bureaux, liens] = await Promise.all([tx.terrainBureau.findMany({ where: { tenantId }, select: { nom: true } }), tx.terrainLienInscription.findMany({ where: { tenantId }, select: { libelle: true } })])
    for (const n of [...bureaux.map(b => 'bureau « ' + b.nom + ' »'), ...liens.map(l => 'lien « ' + l.libelle + ' »')].filter(n => n.includes('« TEST'))) console.log(`Non touché, à décider : ${n}`)
    if (!tests.length && !modeles.length) return console.log('\nRien à retirer.')
    if (tests.length !== INTERVENANTS || modeles.length !== MODELES.length) throw new Error('nombre inattendu. Envoyez cette liste à Claude.')
    if (tests.some(c => c._count.affectations)) throw new Error('un intervenant d’essai est affecté à une mission.')
    if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    const copie = `local-recovery/tests-missions-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true }); fs.writeFileSync(copie, JSON.stringify({ intervenants: tests, modeles }, null, 1))
    const a = await tx.terrainControleur.deleteMany({ where: { tenantId, id: { in: tests.map(c => c.id) } } }), b = await tx.tenantCatalogValue.deleteMany({ where: { tenantId, entityType: 'MISSION_TEMPLATE', entityId: { in: modeles.map(f => f.entityId) } } })
    if (a.count !== tests.length || b.count !== modeles.length) throw new Error('retrait incomplet.')
    console.log(`\nAppliqué : ${a.count} intervenants et ${b.count} modèles retirés. Copie : ${copie}`)
  }, { timeout: 60000 })
})().catch(e => { console.error('ARRÊT, rien n’est retiré : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
