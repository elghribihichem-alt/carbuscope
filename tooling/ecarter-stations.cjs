// Stations écartées (23/12/2026) : la fiche reste en base, mais plus aucune carte, liste, statistique ni calcul ne la lit.
//   node tooling/ecarter-stations.cjs                                essai : montre ce qui serait écarté, n'écrit rien
//   node tooling/ecarter-stations.cjs --appliquer                    migration 20261223_stations_ecartees, puis la liste
//   --liste=chemin.json                                              défaut : data/referentiels/stations-ecartees-2026-12-23.json
//   --ecarter=CODE,CODE --motif="…"                                  écarte ces stations au lieu de la liste
//   --reintegrer=CODE,CODE                                           remet ces stations dans le référentiel
// Après une première application : npm run db:generate (serveur arrêté), build, redémarrage.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const arg = k => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3), codes = k => (arg(k) ?? '').split(',').map(c => c.trim()).filter(Boolean)
const appliquer = process.argv.includes('--appliquer'), NOM = '20261223_stations_ecartees', AUTEUR = 'Référentiel BLACK BARIL'
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
const colonne = async c => (await c.$queryRaw`SELECT 1 FROM information_schema.columns WHERE table_name = 'Station' AND column_name = 'ecarteeLe'`).length > 0
;(async () => {
  const retour = codes('reintegrer'), choix = codes('ecarter')
  if (choix.length && (arg('motif') ?? '').trim().length < 5) throw Error('Ajoutez --motif="…" (5 caractères au moins).')
  const demandes = retour.length ? retour.map(code => ({ code, motif: null })) : choix.length ? choix.map(code => ({ code, motif: arg('motif').trim() }))
    : JSON.parse(fs.readFileSync(arg('liste') ?? 'data/referentiels/stations-ecartees-2026-12-23.json', 'utf8')).stations
  const presente = await colonne(db)
  const lire = c => presente
    ? c.$queryRaw`SELECT s.id, s.code, s.name, s.status, b.name AS enseigne, s."ecarteeLe", s."ecarteeMotif" FROM "Station" s LEFT JOIN "Brand" b ON b.id = s."brandId"`
    : c.$queryRaw`SELECT s.id, s.code, s.name, s.status, b.name AS enseigne, NULL::timestamp AS "ecarteeLe", NULL::text AS "ecarteeMotif" FROM "Station" s LEFT JOIN "Brand" b ON b.id = s."brandId"`
  const base = await lire(db), parCode = new Map(base.map(s => [s.code, s]))
  const inconnus = demandes.filter(d => !parCode.has(d.code)), noms = demandes.filter(d => d.nom && parCode.has(d.code) && parCode.get(d.code).name.trim() !== d.nom)
  if (inconnus.length || noms.length) throw Error(`Liste à corriger : ${[...inconnus.map(d => `${d.code} absent de la base`), ...noms.map(d => `${d.code} s’appelle « ${parCode.get(d.code).name} », pas « ${d.nom} »`)].join(' ; ')}`)
  const actions = demandes.map(d => ({ ...d, s: parCode.get(d.code) })).filter(d => d.motif ? !d.s.ecarteeLe : d.s.ecarteeLe)
  const deja = base.filter(s => s.ecarteeLe).length
  console.log(`${base.length} stations en base · ${deja} déjà écartée(s) · ${appliquer ? 'APPLICATION' : 'ESSAI : rien n’est écrit'}\n`)
  for (const d of actions) console.log(`  ${d.motif ? 'écarter' : 'réintégrer'} · ${d.s.enseigne ?? '—'} · ${d.code} ${d.s.name}${d.motif ? ` · ${d.motif}` : ''}`)
  const apres = base.length - deja + actions.filter(d => !d.motif).length - actions.filter(d => d.motif).length
  console.log(`\n${actions.length} changement(s). Stations visibles ensuite : ${apres}.`)
  if (!appliquer) { console.log('Aucune écriture. Relancez avec --appliquer.'); return }
  await db.$transaction(async tx => {
    if (!presente) for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    if (!(await tx.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`).length)
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
    for (const d of actions) {
      if (d.motif) await tx.$executeRaw`UPDATE "Station" SET "ecarteeLe" = CURRENT_TIMESTAMP, "ecarteeMotif" = ${d.motif} WHERE id = ${d.s.id}`
      else await tx.$executeRaw`UPDATE "Station" SET "ecarteeLe" = NULL, "ecarteeMotif" = NULL WHERE id = ${d.s.id}`
    }
    if (actions.length) await tx.stationHistory.createMany({ data: actions.map(d => ({ stationId: d.s.id, field: 'ecartee', oldValue: d.s.ecarteeMotif ?? '—', newValue: d.motif ?? 'Réintégrée', author: AUTEUR, source: 'Console' })) })
  }, { timeout: 60_000 })
  const [d] = await application.$queryRaw`SELECT has_column_privilege('"Station"', 'ecarteeLe', 'SELECT') AS lire, has_column_privilege('"Station"', 'ecarteeLe', 'UPDATE') AS ecrire`
  console.log(`Écrit. Droits du compte de l'application : lecture ${d.lire ? 'oui' : 'NON'}, écriture ${d.ecrire ? 'oui' : 'NON'}.`)
  if (!d.lire || !d.ecrire) process.exitCode = 1
  console.log(presente ? 'Redémarrez le serveur.' : 'Serveur arrêté, lancez : npm run db:generate, puis npm run build et npm run start.')
})().catch(e => { console.error('ÉCHEC, rien n’est écrit : ' + e.message); process.exitCode = 1 }).finally(() => Promise.all([db.$disconnect(), application.$disconnect()]))
