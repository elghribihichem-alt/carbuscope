// Retire les données de démonstration de la franchise et les anciennes alertes du Radar (décision de l'utilisateur, 23/12/2026).
//   node tooling/retirer-demo-franchise-radar.cjs              essai : montre tout, n'écrit rien
//   node tooling/retirer-demo-franchise-radar.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Candidatures : seulement les adresses inventées par les anciens jeux de démonstration et les deux tests « QA ». Leurs contrats
// partent avec elles. Une candidature avec une autre adresse n'est jamais touchée : elle est signalée.
// Alertes du Radar : toutes. Elles datent d'avant les positions vérifiées et la détection est suspendue (méthode en revue).
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
const G = 'gmail.com', DEMO = new Set([
  ...['amel.dridi', 'fethi.gharbi', 'karim.maalej', 'leila.chaabane', 'mohamedali.trabelsi', 'nadia.jaziri', 'rania.mansouri', 'sonia.belhaj', 'walid.zorgati', 'youssef.hamdi', 'dorra.marzouki', 'ines.saadi', 'rim.ayadi', 'slim.tounsi', 'sonia.zouari', 'yassine.lahiani'].map(n => `${n}@${G}`),
  'hichem.bouazizi@yahoo.fr', 'mounir.ayari@planet.tn', 'samir.benamor@topnet.tn', 'slim.kefi@yahoo.fr', 'amel.rekik@outlook.com', 'fathi.dridi@yahoo.fr', 'karim.nasri@topnet.tn', 'mehdi.oueslati@yahoo.fr', 'nizar.ferchichi@topnet.tn',
  'qa.nav@test.tn', 'qa.t54b3b@test.tn'])
const inventee = c => DEMO.has(c.email.trim().toLowerCase()) || c.email.toLowerCase().endsWith('@example.tn')
;(async () => {
  await db.$transaction(async tx => {
    const toutes = await tx.franchiseCandidate.findMany({ include: { contracts: true }, orderBy: [{ brandSlug: 'asc' }, { fullName: 'asc' }] })
    const demo = toutes.filter(inventee), autres = toutes.filter(c => !inventee(c)), alertes = await tx.zoneAlert.findMany({ orderBy: { createdAt: 'asc' } })
    console.log(`Candidatures inventées à retirer : ${demo.length}, avec ${demo.reduce((n, c) => n + c.contracts.length, 0)} contrat(s)`)
    for (const c of demo) console.log(`   ${c.brandSlug} · ${c.fullName} · ${c.email}${c.contracts.length ? ` · ${c.contracts.map(k => k.reference).join(', ')}` : ''}`)
    console.log(`\nAlertes du Radar à retirer : ${alertes.length}`)
    for (const a of alertes) console.log(`   ${a.createdAt.toISOString().slice(0, 10)} · ${a.message}`)
    console.log(`\nCandidatures gardées : ${autres.length}${autres.length ? ` (à examiner : ${autres.map(c => `${c.fullName}, ${c.email}`).join(' ; ')})` : ''}`)
    if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    const copie = `local-recovery/demo-franchise-radar-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true }); fs.writeFileSync(copie, JSON.stringify({ candidatures: demo, alertes }, null, 1))
    await tx.franchiseContract.deleteMany({ where: { candidateId: { in: demo.map(c => c.id) } } })
    await tx.franchiseCandidate.deleteMany({ where: { id: { in: demo.map(c => c.id) } } })
    await tx.zoneAlert.deleteMany({ where: { id: { in: alertes.map(a => a.id) } } })
    console.log(`\nAppliqué. Copie : ${copie}`)
  }, { timeout: 60000 })
})().catch(e => { console.error('ÉCHEC, rien n’est écrit : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
