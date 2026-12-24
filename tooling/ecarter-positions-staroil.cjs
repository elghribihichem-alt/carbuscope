// Staroil (décision du 24/12/2026) : les positions livrées ne correspondent pas aux noms (31 sur 39 à plus de 1 km du site officiel).
// Les stations restent visibles, avec la mention « position à relever », et sortent de tous les calculs de distance.
//   node tooling/ecarter-positions-staroil.cjs               essai : montre la liste, n'écrit rien
//   node tooling/ecarter-positions-staroil.cjs --appliquer   territoryCheck = POSITION_A_VERIFIER
// Coordonnées, noms et délégations inchangés. Une station déjà relevée (CONFIRMEE_TERRAIN) n'est jamais touchée ; un relevé la réintègre.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
;(async () => {
  const toutes = await db.$queryRaw`SELECT s.id, s.code, s.name, s."territoryCheck" FROM "Station" s JOIN "Brand" b ON b.id = s."brandId" WHERE b.slug = 'staroil' AND s."ecarteeLe" IS NULL ORDER BY s.code`
  const cibles = toutes.filter(s => s.territoryCheck !== 'CONFIRMEE_TERRAIN' && !String(s.territoryCheck ?? '').startsWith('POSITION_'))
  console.log(`${toutes.length} stations Staroil · ${toutes.length - cibles.length} déjà relevées ou déjà marquées · ${cibles.length} à marquer`)
  for (const s of cibles) console.log(`  ${s.code}  ${s.name}`)
  if (!appliquer) return console.log('Essai : rien n’est écrit. Relancez avec --appliquer.')
  if (!cibles.length) return console.log('Rien à faire.')
  const copie = `local-recovery/avant-positions-staroil-${Date.now()}.json`; fs.writeFileSync(copie, JSON.stringify(cibles, null, 1))
  const n = await db.$executeRaw`UPDATE "Station" SET "territoryCheck" = 'POSITION_A_VERIFIER' WHERE id = ANY(${cibles.map(s => s.id)}) AND "territoryCheck" IS DISTINCT FROM 'CONFIRMEE_TERRAIN'`
  console.log(`${n} station(s) marquée(s) « position à relever ». Copie d’avant : ${copie}`)
})().catch(e => { console.error('ÉCHEC : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
