// Périmètre géographique par utilisateur (19/12/2026) : colonne TenantMemberAccess.stationScope.
//   node tooling/apply-perimetre-utilisateur.cjs              AFFICHE l'état, n'écrit rien
//   node tooling/apply-perimetre-utilisateur.cjs --appliquer  migration 20261219_perimetre_utilisateur, puis : npm run db:generate
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const appliquer = process.argv.includes('--appliquer')
const NOM = '20261219_perimetre_utilisateur'
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const proprietaire = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const application = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
;(async () => {
  const colonne = async () => (await proprietaire.$queryRaw`SELECT 1 FROM information_schema.columns WHERE table_name = 'TenantMemberAccess' AND column_name = 'stationScope'`).length > 0
  const deja = (await proprietaire.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`).length > 0
  const membres = await proprietaire.tenantMemberAccess.count()
  console.log(`Migration ${NOM} : ${deja ? 'déjà appliquée' : 'à appliquer'} · colonne présente : ${await colonne() ? 'oui' : 'non'} · affectations : ${membres} (toutes garderont le périmètre de leur profil)`)
  if (!appliquer) { console.log('Aucune écriture. Relancez avec --appliquer.'); return }
  if (!deja) await proprietaire.$transaction(async tx => {
    for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  })
  // Le compte de l'application doit lire et écrire la colonne.
  const [d] = await application.$queryRaw`SELECT has_column_privilege('"TenantMemberAccess"', 'stationScope', 'SELECT') AS lire, has_column_privilege('"TenantMemberAccess"', 'stationScope', 'UPDATE') AS ecrire`
  console.log(`Colonne présente : ${await colonne() ? 'oui' : 'non'} · droits du compte de l'application : lecture ${d.lire ? 'oui' : 'NON'}, écriture ${d.ecrire ? 'oui' : 'NON'}`)
  if (!d.lire || !d.ecrire) { process.exitCode = 1; return }
  console.log('Lancez maintenant : npm run db:generate')
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => Promise.all([proprietaire.$disconnect(), application.$disconnect()]))
