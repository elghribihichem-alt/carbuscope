// Shadow Market refait (24/12/2026) : table PointInformel, vide.
//   node tooling/apply-points-informels.cjs              AFFICHE l'état, n'écrit rien
//   node tooling/apply-points-informels.cjs --appliquer  crée la table et donne ses droits à l'application, puis : npm run db:generate
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), NOM = '20261225_points_informels', DROITS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE']
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const proprietaire = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
;(async () => {
  const presente = async () => (await proprietaire.$queryRaw`SELECT to_regclass('"PointInformel"')::text AS t`)[0].t !== null
  const deja = (await proprietaire.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`).length > 0
  console.log(`Migration ${NOM} : ${deja ? 'déjà appliquée' : 'à appliquer'} · table présente : ${await presente() ? 'oui' : 'non'}`)
  const [ancien] = await proprietaire.$queryRaw`SELECT (SELECT count(*)::int FROM "ShadowSiteV2") AS points, (SELECT count(*)::int FROM "ShadowObservationV2") AS releves`
  console.log(`Ancien Shadow Market : ${ancien.points} point(s), ${ancien.releves} relevé(s). Ses tables ne sont pas touchées.`)
  if (ancien.points || ancien.releves) { console.log('Des données existent dans l’ancien module : arrêt, à voir avec Claude avant de continuer.'); process.exitCode = 1; return }
  if (!appliquer) { console.log('Aucune écriture. Relancez avec --appliquer.'); return }
  if (!deja) await proprietaire.$transaction(async tx => {
    for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  }, { timeout: 30000 })
  const role = '"' + decodeURIComponent(new URL(env.DATABASE_URL).username).replaceAll('"', '""') + '"'
  await proprietaire.$executeRawUnsafe(`GRANT ${DROITS.join(', ')} ON "PointInformel" TO ${role}`)
  // Contrôle avec le compte réel de l'application, pas avec celui du propriétaire.
  const manquants = []
  for (const d of DROITS) if (!(await application.$queryRaw`SELECT has_table_privilege('"PointInformel"', ${d}) AS ok`)[0].ok) manquants.push(d)
  console.log(`Table présente : ${await presente() ? 'oui' : 'NON'} · droits du compte de l'application : ${manquants.length ? 'MANQUANTS ' + manquants.join(', ') : 'complets'}`)
  if (manquants.length) { process.exitCode = 1; return }
  console.log('Lancez maintenant : npm run db:generate, puis le build.')
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => Promise.all([proprietaire.$disconnect(), application.$disconnect()]))
