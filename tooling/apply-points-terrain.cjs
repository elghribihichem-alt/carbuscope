// Mobility Hubs refait (25/12/2026) : la table des points informels devient PointTerrain et accueille aussi les garages.
//   node tooling/apply-points-terrain.cjs              AFFICHE l'état, n'écrit rien
//   node tooling/apply-points-terrain.cjs --appliquer  SERVEUR ARRÊTÉ. Transforme la table, garde les points, puis : npm run db:generate
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), NOM = '20261225b_points_terrain', DROITS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE']
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const proprietaire = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
;(async () => {
  const existe = async t => (await proprietaire.$queryRawUnsafe(`SELECT to_regclass('"${t}"')::text AS t`))[0].t !== null
  const compter = async t => (await proprietaire.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}"`))[0].n
  const ancienne = await existe('PointInformel'), nouvelle = await existe('PointTerrain'), avant = ancienne ? await compter('PointInformel') : nouvelle ? await compter('PointTerrain') : 0
  console.log(`Migration ${NOM} : ${nouvelle ? 'déjà appliquée' : ancienne ? 'à appliquer' : 'IMPOSSIBLE, lancez d’abord tooling/apply-points-informels.cjs --appliquer'} · ${avant} point(s) enregistré(s)`)
  if (!ancienne && !nouvelle) { process.exitCode = 1; return }
  const [{ sites, etudes }] = await proprietaire.$queryRaw`SELECT count(*) FILTER (WHERE "entityType" LIKE 'HUB_SITE%')::int AS sites, count(*) FILTER (WHERE "entityType" LIKE 'HUB_%' AND "entityType" NOT LIKE 'HUB_SITE%')::int AS etudes FROM "TenantCatalogValue"`
  console.log(`Ancien Mobility Hubs, toutes enseignes : ${sites} site(s), ${etudes} autre(s) fiche(s). Elles ne sont ni lues ni effacées par ce script.`)
  if (!appliquer) { console.log('Aucune écriture. Relancez avec --appliquer, serveur arrêté.'); return }
  if (!nouvelle) await proprietaire.$transaction(async tx => {
    for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  }, { timeout: 30000 })
  const apres = await compter('PointTerrain'), manquants = []
  for (const d of DROITS) if (!(await application.$queryRaw`SELECT has_table_privilege('"PointTerrain"', ${d}) AS ok`)[0].ok) manquants.push(d)
  console.log(`Table PointTerrain : ${apres} point(s), ${apres === avant ? 'aucun perdu' : 'NOMBRE DIFFÉRENT'} · droits du compte de l'application : ${manquants.length ? 'MANQUANTS ' + manquants.join(', ') : 'complets'}`)
  if (manquants.length || apres !== avant) { process.exitCode = 1; return }
  console.log('Lancez maintenant : npm run db:generate, puis le build.')
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => Promise.all([proprietaire.$disconnect(), application.$disconnect()]))
