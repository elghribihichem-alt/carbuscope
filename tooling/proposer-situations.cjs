// Situation des stations (24/12/2026) : le calcul PROPOSE, la console confirme. Une situation confirmée n'est jamais touchée.
//   node tooling/proposer-situations.cjs               essai : montre tout, n'écrit rien (détail dans tmp/situations-proposees.json)
//   node tooling/proposer-situations.cjs --appliquer   migration 20261224_situation_stations, puis les propositions
// Peut être relancé après un relevé de positions : les propositions sont refaites, les confirmations gardées.
// Après la première application : serveur arrêté, npm run db:generate, npm run build, npm run start.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const { charger, proposer } = require('./lib/situation.cjs')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), NOM = '20261224_situation_stations'
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
// Positions livrées non fiables, même quand le nom de la délégation concorde. Staroil (comparée au site officiel le 11/12/2026) :
// 31 stations sur 39 à plus de 1 km, écart médian 12 km. Aucune proposition avant le relevé, qui marque la station CONFIRMEE_TERRAIN.
const A_RELEVER = new Set(['staroil']), fiable = s => s.territoryCheck === 'CONFIRMEE_TERRAIN' || !A_RELEVER.has(s.slug)
const compter = (l, f) => l.reduce((m, x) => { const k = f(x); m[k] = (m[k] ?? 0) + 1; return m }, {})
;(async () => {
  const presente = (await db.$queryRaw`SELECT 1 FROM information_schema.columns WHERE table_name = 'Station' AND column_name = 'situation'`).length > 0
  const stations = await db.$queryRaw`SELECT s.id, s.code, s.name, s.address, s.lat, s.lng, s."territoryCheck", s."roadLinks", s."delegationCode", coalesce(b.name, '—') AS enseigne, b.slug, t.nom AS delegation FROM "Station" s LEFT JOIN "Brand" b ON b.id = s."brandId" LEFT JOIN "TerritoireNom" t ON t.code = s."delegationCode" WHERE s."ecarteeLe" IS NULL ORDER BY s.code`
  const densites = new Map((await db.$queryRaw`SELECT a.code, NULLIF(regexp_replace(coalesce(a.properties->>'population_2024',''),'[^0-9]','','g'),'')::int AS pop, ST_Area(a.geometry::geography)/1e6 AS km2 FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id = a."datasetId" AND d.active WHERE a.level = 'delegation'`).map(r => [r.code, r.pop && r.km2 ? r.pop / Number(r.km2) : null]))
  const confirmees = new Set(presente ? (await db.$queryRaw`SELECT id FROM "Station" WHERE "situationEtat" = 'CONFIRMEE'`).map(s => s.id) : [])
  const ref = charger(), res = stations.filter(s => !confirmees.has(s.id)).map(s => ({ s, p: !fiable(s) ? null : proposer(ref, { ...s, roadLinks: Array.isArray(s.roadLinks) ? s.roadLinks : [], densite: densites.get(s.delegationCode) ?? null }) }))
  const faites = res.filter(r => r.p)
  console.log(`${stations.length} stations · ${confirmees.size} déjà confirmée(s), non touchée(s) · ${appliquer ? 'APPLICATION' : 'ESSAI : rien n’est écrit'}`)
  console.log(`Propositions : ${faites.length} · position à relever d’abord : ${res.length - faites.length}`)
  console.log('Par situation :', compter(faites, r => r.p.situation)); console.log('Par confiance :', compter(faites, r => r.p.confiance)); console.log('Repères lus dans les noms et adresses :', compter(faites.flatMap(r => r.p.reperes), x => x))
  fs.mkdirSync('tmp', { recursive: true }); fs.writeFileSync('tmp/situations-proposees.json', JSON.stringify(res.map(({ s, p }) => ({ code: s.code, enseigne: s.enseigne, nom: s.name, adresse: s.address, axes: (Array.isArray(s.roadLinks) ? s.roadLinks : []).map(l => `${l.code} ${l.relation}`), ...p })), null, 0))
  console.log('Détail : tmp/situations-proposees.json')
  if (!appliquer) return console.log('Aucune écriture. Relancez avec --appliquer.')
  await db.$transaction(async tx => {
    if (!presente) for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    if (!(await tx.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`).length)
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
    for (const { s, p } of res) await tx.$executeRaw`UPDATE "Station" SET "situation" = ${p?.situation ?? null}, "situationEtat" = ${p ? 'PROPOSEE' : null}, "situationConfiance" = ${p?.confiance ?? null}, "situationRaison" = ${p?.raison ?? null}, "reperes" = ${JSON.stringify(p?.reperes ?? [])}::jsonb WHERE id = ${s.id} AND "situationEtat" IS DISTINCT FROM 'CONFIRMEE'`
  }, { timeout: 120_000 })
  const [d] = await application.$queryRaw`SELECT has_column_privilege('"Station"', 'situation', 'SELECT') AS lire, has_column_privilege('"Station"', 'situation', 'UPDATE') AS ecrire`
  console.log(`Écrit. Droits du compte de l'application : lecture ${d.lire ? 'oui' : 'NON'}, écriture ${d.ecrire ? 'oui' : 'NON'}.`)
  if (!d.lire || !d.ecrire) process.exitCode = 1
  console.log(presente ? 'Redémarrez le serveur.' : 'Serveur arrêté, lancez : npm run db:generate, puis npm run build et npm run start.')
})().catch(e => { console.error('ÉCHEC, rien n’est écrit : ' + e.message); process.exitCode = 1 }).finally(() => Promise.all([db.$disconnect(), application.$disconnect()]))
