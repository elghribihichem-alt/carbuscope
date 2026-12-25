// Affichage urbain, lot 16 (25/12/2026) : accès des régies et boîte de dépôt (réponses, photos, faces proposées).
//   node tooling/apply-regies.cjs              AFFICHE l'état, n'écrit rien
//   node tooling/apply-regies.cjs --appliquer  SERVEUR ARRÊTÉ. Crée les deux tables, puis : npm run db:generate
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer'), NOM = '20261225d_regies', TABLES = ['RegieAcces', 'AffichageDepot'], DROITS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE']
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const proprietaire = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
;(async () => {
  const presentes = []; for (const t of TABLES) if ((await proprietaire.$queryRawUnsafe(`SELECT to_regclass('"${t}"')::text AS t`))[0].t !== null) presentes.push(t)
  console.log(`Migration ${NOM} : ${presentes.length === TABLES.length ? 'déjà appliquée' : presentes.length ? 'INCOMPLÈTE : ' + presentes.join(', ') : 'à appliquer'} (tables ${TABLES.join(' et ')})`)
  if (presentes.length && presentes.length < TABLES.length) { process.exitCode = 1; return }
  if (!appliquer) { console.log('Aucune écriture. Relancez avec --appliquer, serveur arrêté.'); return }
  if (!presentes.length) await proprietaire.$transaction(async tx => {
    for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  }, { timeout: 30000 })
  const manquants = []; for (const t of TABLES) for (const d of DROITS) if (!(await application.$queryRawUnsafe(`SELECT has_table_privilege('"${t}"', '${d}') AS ok`))[0].ok) manquants.push(`${t} ${d}`)
  console.log(`Droits du compte de l'application : ${manquants.length ? 'MANQUANTS ' + manquants.join(', ') : 'complets'}`)
  if (manquants.length) { process.exitCode = 1; return }
  console.log('Lancez maintenant : npm run db:generate, puis le build.')
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => Promise.all([proprietaire.$disconnect(), application.$disconnect()]))
