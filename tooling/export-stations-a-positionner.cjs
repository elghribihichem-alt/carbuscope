// Lecture seule : exporte les stations dont la position est douteuse (POSITION_PAR_DEFAUT, POSITION_A_VERIFIER)
// pour la feuille de correction des positions. N'écrit rien en base.
//   node tooling/export-stations-a-positionner.cjs   → tmp/stations-a-positionner.json
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
;(async () => {
  const lignes = await db.$queryRaw`
    SELECT s.code, s.name, coalesce(b.name, '?') AS enseigne, s.address, s.gouvernorat, s.delegation,
           s."governorateCode", s."delegationCode", g.nom AS "gouvCode", d.nom AS "delegCode",
           s."territoryCheck" AS controle, s.lat, s.lng,
           count(*) OVER (PARTITION BY round(s.lat::numeric, 5), round(s.lng::numeric, 5))::int AS "memePoint"
    FROM "Station" s
    LEFT JOIN "Brand" b ON b.id = s."brandId"
    LEFT JOIN "TerritoireNom" g ON g.code = s."governorateCode"
    LEFT JOIN "TerritoireNom" d ON d.code = s."delegationCode"
    WHERE s."territoryCheck" IN ('POSITION_PAR_DEFAUT', 'POSITION_A_VERIFIER')
    ORDER BY (s."delegationCode" IS NULL) DESC, g.nom, s.code`
  fs.mkdirSync('tmp', { recursive: true })
  fs.writeFileSync('tmp/stations-a-positionner.json', JSON.stringify(lignes, null, 1))
  const sansDeleg = lignes.filter(l => !l.delegationCode).length
  console.log(`${lignes.length} stations exportées (dont ${sansDeleg} sans délégation) → tmp/stations-a-positionner.json`)
  await db.$disconnect()
})().catch(async e => { console.error(e.message); await db.$disconnect(); process.exit(1) })
