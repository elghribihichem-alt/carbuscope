// Affichage urbain (25/12/2026) : droit de compléter les panneaux Vista depuis la console. Aucune donnée n'est changée.
//   node tooling/apply-affichage.cjs              AFFICHE l'état, n'écrit rien
//   node tooling/apply-affichage.cjs --appliquer  donne le droit au compte de l'application, puis le vérifie
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), NOM = '20261225c_affichage_acces', DROITS = ['SELECT', 'UPDATE']
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const proprietaire = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
const manquants = async () => { const m = []; for (const d of DROITS) if (!(await application.$queryRaw`SELECT has_table_privilege('"MediaUrbanReference"', ${d}) AS ok`)[0].ok) m.push(d); return m }
;(async () => {
  const [{ n }] = await proprietaire.$queryRaw`SELECT count(*)::int AS n FROM "MediaUrbanReference"`, [{ deja }] = await proprietaire.$queryRaw`SELECT count(*)::int AS deja FROM "_prisma_migrations" WHERE migration_name = ${NOM}`
  const [{ anciens, campagnes }] = await proprietaire.$queryRaw`SELECT (SELECT count(*)::int FROM "MediaPanel") AS anciens, (SELECT count(*)::int FROM "MediaSimulation") AS campagnes`
  const avant = await manquants()
  console.log(`Panneaux communs : ${n} · migration ${NOM} : ${deja ? 'déjà appliquée' : 'à appliquer'} · droits de l'application : ${avant.length ? 'manque ' + avant.join(', ') : 'complets'}`)
  console.log(`Ancien module, gardé en base sans être lu : ${anciens} panneau(x), ${campagnes} scénario(s).`)
  if (deja && !avant.length) return console.log('Rien à faire.')
  if (!appliquer) return console.log('Aucune écriture. Relancez avec --appliquer.')
  await proprietaire.$transaction(async tx => {
    await tx.$executeRawUnsafe(sql)
    if (!deja) await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  })
  const apres = await manquants()
  console.log(apres.length ? `ÉCHEC : il manque encore ${apres.join(', ')}.` : 'Droits complets. Lancez maintenant le build.')
  if (apres.length) process.exitCode = 1
})().catch(e => { console.error('ARRÊT : ' + e.message); process.exitCode = 1 }).finally(() => Promise.all([proprietaire.$disconnect(), application.$disconnect()]))
