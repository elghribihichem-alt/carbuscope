// Démographie : « Graïba » et « Ghraïba » (Sfax) sont deux écritures de la même délégation, El Ghraïba. On garde « Ghraïba ».
//   node tooling/corriger-doublon-graiba.cjs              essai : montre les deux lignes, n'écrit rien
//   node tooling/corriger-doublon-graiba.cjs --appliquer  copie la ligne « Graïba » dans local-recovery, puis la supprime
// Refus si la ligne à supprimer porte la moindre valeur ou si une cité y est rattachée : rien n'est perdu ni deviné.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const appliquer = process.argv.includes('--appliquer')
const VALEURS = ['population', 'urbanPct', 'ruralPct', 'vehiclesLight', 'vehiclesUtility', 'vehiclesHeavy', 'vehiclesBuses', 'vehiclesMotorcycles']
;(async () => {
  await db.$transaction(async tx => {
    const lignes = await tx.demographicDelegation.findMany({ where: { governorateCode: 'TN-61', delegation: { in: ['Graïba', 'Ghraïba'] } } })
    const garder = lignes.find(l => l.delegation === 'Ghraïba'), retirer = lignes.find(l => l.delegation === 'Graïba')
    if (!retirer) return console.log('Aucune ligne « Graïba » : rien à faire.')
    if (!garder || !garder.delegationCode || garder.delegationCode !== retirer.delegationCode) throw new Error('Les deux lignes ne portent pas le même code : arrêt.')
    const remplies = VALEURS.filter(v => retirer[v] != null)
    const cites = await tx.demographicCite.count({ where: { gouvernorat: retirer.gouvernorat, delegation: retirer.delegation } })
    console.log(`Gardée    : ${garder.delegation} (${garder.delegationCode})\nSupprimée : ${retirer.delegation} (${retirer.delegationCode}) · valeurs remplies : ${remplies.length} · cités rattachées : ${cites}`)
    if (remplies.length || cites) throw new Error('La ligne à supprimer n’est pas vide : arrêt, rien n’est écrit.')
    if (!appliquer) return console.log('Essai : rien n’est écrit. Ajouter --appliquer pour supprimer.')
    fs.mkdirSync('local-recovery', { recursive: true })
    fs.writeFileSync('local-recovery/doublon-graiba.json', JSON.stringify(retirer, null, 2))
    await tx.demographicDelegation.delete({ where: { id: retirer.id } })
    console.log(`Appliqué. Il reste ${await tx.demographicDelegation.count()} lignes. Copie : local-recovery/doublon-graiba.json`)
  })
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
