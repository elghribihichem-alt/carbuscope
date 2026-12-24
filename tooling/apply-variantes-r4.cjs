// Référentiel territorial : écritures reconnues ajoutées après R1, validées par l'utilisateur.
//   node tooling/apply-variantes-r4.cjs              AFFICHE ce qui serait ajouté, n'écrit rien
//   node tooling/apply-variantes-r4.cjs --appliquer  ajoute (sans doublon) ; le serveur les prend en compte sous 10 minutes
// 19/12/2026 : « Al Munastir » pour le GOUVERNORAT Monastir (elle n'existait que pour la délégation) — seul cas trouvé
// en comparant les écritures des délégations chefs-lieux à celles de leur gouvernorat.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const appliquer = process.argv.includes('--appliquer')
const cle = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const AJOUTS = [['TN-52', 'GOUVERNORAT', 'Al Munastir', 'USAGE']]
;(async () => {
  for (const [code, niveau, variante, source] of AJOUTS) {
    const [lieu] = await db.$queryRaw`SELECT nom, niveau FROM "TerritoireNom" WHERE code = ${code}`
    if (!lieu || lieu.niveau !== niveau) throw new Error(`${code} : lieu absent ou de niveau ${lieu?.niveau ?? '—'} (attendu ${niveau})`)
    const k = cle(variante)
    // Une même clé sur deux lieux du MÊME niveau rendrait la reconnaissance ambiguë : refusé.
    const conflit = await db.$queryRaw`SELECT v.code FROM "TerritoireVariante" v JOIN "TerritoireNom" n ON n.code = v.code WHERE v.cle = ${k} AND n.niveau = ${niveau} AND v.code <> ${code}`
    if (conflit.length) throw new Error(`« ${variante} » est déjà reconnu pour ${conflit.map(c => c.code).join(', ')} au même niveau`)
    const deja = await db.$queryRaw`SELECT 1 FROM "TerritoireVariante" WHERE code = ${code} AND cle = ${k}`
    console.log(`${code} ${lieu.nom} ← « ${variante} » (clé ${k}) : ${deja.length ? 'déjà présent' : appliquer ? 'ajouté' : 'à ajouter'}`)
    if (appliquer && !deja.length) await db.$executeRaw`INSERT INTO "TerritoireVariante" ("id","code","variante","cle","source") VALUES (${randomUUID()}, ${code}, ${variante}, ${k}, ${source}) ON CONFLICT ("code","cle") DO NOTHING`
  }
  if (!appliquer) console.log('Aucune écriture. Relancez avec --appliquer.')
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
