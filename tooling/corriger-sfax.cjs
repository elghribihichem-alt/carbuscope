// Corrige « SFAOui » en « SFAX » (24/12/2026) : un ancien remplacement automatique de X par « Oui » a abîmé des noms et des adresses.
//   node tooling/corriger-sfax.cjs               essai : montre tout, n'écrit rien
//   node tooling/corriger-sfax.cjs --appliquer   copie dans local-recovery, puis corrige, en une seule transaction
// Seul « SFAOui », écrit exactement ainsi, est corrigé. Tout autre mot en capitales qui contient « Oui » est seulement signalé.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
const reparer = t => t.replaceAll('SFAOui', 'SFAX'), suspect = t => /[A-Z]Oui/.test(reparer(t))
;(async () => {
  await db.$transaction(async tx => {
    const stations = await tx.$queryRaw`SELECT id, code, name, address FROM "Station" WHERE name LIKE '%Oui%' OR address LIKE '%Oui%' ORDER BY code`
    const prives = await tx.$queryRaw`SELECT "tenantId", "entityId", "entityType" FROM "TenantCatalogValue" WHERE "values"::text LIKE '%SFAOui%'`
    const aFaire = stations.map(s => ({ ...s, nom: reparer(s.name), adresse: reparer(s.address) })).filter(s => s.nom !== s.name || s.adresse !== s.address)
    console.log(`${aFaire.length} station(s) à corriger · ${appliquer ? 'APPLICATION' : 'ESSAI : rien n’est écrit'}`)
    for (const s of aFaire) { if (s.nom !== s.name) console.log(`   ${s.code} · nom : ${s.name} → ${s.nom}`); if (s.adresse !== s.address) console.log(`   ${s.code} · adresse : ${s.address} → ${s.adresse}`) }
    for (const s of stations.filter(s => suspect(s.name) || suspect(s.address))) console.log(`   À voir, non corrigé : ${s.code} · ${s.name} · ${s.address}`)
    if (prives.length) console.log(`   À voir, non corrigé : ${prives.length} saisie(s) privée(s) d’enseigne contiennent aussi « SFAOui » (${prives.map(p => `${p.entityType} ${p.entityId}`).join(', ')})`)
    if (!appliquer) return console.log('Aucune écriture. Relancez avec --appliquer.')
    if (!aFaire.length) return console.log('Rien à corriger.')
    const copie = `local-recovery/avant-sfax-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true }); fs.writeFileSync(copie, JSON.stringify(aFaire, null, 1))
    for (const s of aFaire) await tx.$executeRaw`UPDATE "Station" SET name = ${s.nom}, address = ${s.adresse}, "updatedAt" = CURRENT_TIMESTAMP WHERE id = ${s.id}`
    await tx.stationHistory.createMany({ data: aFaire.flatMap(s => [['name', s.name, s.nom], ['address', s.address, s.adresse]].filter(([, a, b]) => a !== b).map(([field, oldValue, newValue]) => ({ stationId: s.id, field, oldValue, newValue, author: 'Référentiel BLACK BARIL', source: 'Plateforme' }))) })
    console.log(`Corrigé. Copie : ${copie}. Redémarrez le serveur.`)
  }, { timeout: 60_000 })
})().catch(e => { console.error('ÉCHEC, rien n’est écrit : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
