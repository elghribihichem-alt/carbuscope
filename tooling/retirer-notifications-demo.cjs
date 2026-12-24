// Retire les fausses notifications de la cloche (décision de l'utilisateur, 24/12/2026).
//   node tooling/retirer-notifications-demo.cjs              essai : montre tout, n'écrit rien
//   node tooling/retirer-notifications-demo.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Seulement les alertes de notes (WATCHLIST) d'avant le 24/10/2026, date de livraison des vraies stations : elles portent sur
// des avis inventés. Toute autre notification est gardée et signalée. La table et la cloche restent en place.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
const LIMITE = new Date('2026-10-24T00:00:00Z'), fausse = n => n.kind === 'WATCHLIST' && n.createdAt < LIMITE
;(async () => {
  await db.$transaction(async tx => {
    const toutes = await tx.notification.findMany({ orderBy: { createdAt: 'asc' } }), demo = toutes.filter(fausse), autres = toutes.filter(n => !fausse(n))
    const parEnseigne = {}; for (const n of demo) parEnseigne[n.brandSlug] = (parEnseigne[n.brandSlug] || 0) + 1
    console.log(`Fausses notifications à retirer : ${demo.length}`, parEnseigne)
    for (const n of demo) console.log(`   ${n.createdAt.toISOString().slice(0, 10)} · ${n.brandSlug} · ${n.title}`)
    console.log(`Notifications gardées : ${autres.length}`)
    for (const n of autres) console.log(`   ${n.createdAt.toISOString().slice(0, 10)} · ${n.brandSlug} · ${n.kind} · ${n.title}`)
    if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    if (!demo.length) return console.log('\nRien à retirer.')
    const copie = `local-recovery/notifications-demo-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true }); fs.writeFileSync(copie, JSON.stringify(demo, null, 1))
    const r = await tx.notification.deleteMany({ where: { id: { in: demo.map(n => n.id) } } })
    if (r.count !== demo.length) throw new Error(`${r.count} retirées au lieu de ${demo.length}`)
    console.log(`\nAppliqué : ${r.count} retirées. Copie : ${copie}`)
  }, { timeout: 60000 })
})().catch(e => { console.error('ÉCHEC, rien n’est retiré : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
