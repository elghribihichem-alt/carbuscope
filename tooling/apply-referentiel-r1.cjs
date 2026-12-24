// Référentiel territorial, lot R1 : crée les trois tables (migration 20261218_referentiel_territorial) et les remplit
// depuis data/referentiel/territoire-2026-12-18.json (noms validés par l'utilisateur le 18/12/2026 et variantes reconnues),
// puis accorde les droits du compte de l'application (migration 20261218b_referentiel_territorial_acces).
//   node tooling/apply-referentiel-r1.cjs              vérifie tout et affiche ce qui sera fait, sans rien écrire
//   node tooling/apply-referentiel-r1.cjs --appliquer  applique en une seule transaction, puis : npm run db:generate
// Contrôles avant toute écriture : chaque code existe dans le jeu administratif actif, au même niveau et sous le même
// gouvernorat ; les clés des variantes sont recalculées ici et doivent être identiques à celles du fichier ; aucune clé
// ne désigne deux lieux de même niveau dans le même gouvernorat.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL })
const appliquer = process.argv.includes('--appliquer')
const NOM = '20261218_referentiel_territorial'
const NOM_DROITS = '20261218b_referentiel_territorial_acces'
const sqlDroits = fs.readFileSync(`prisma/migrations/${NOM_DROITS}/migration.sql`, 'utf8'), checksumDroits = createHash('sha256').update(sqlDroits).digest('hex')
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const DONNEES = 'data/referentiel/territoire-2026-12-18.json'
const TABLES = ['TerritoireNom', 'TerritoireVariante', 'TerritoireNomEnseigne']
const AUTEUR = 'referentiel-r1'

// Même règle que src/lib/territoire (lot R2) : sans accents, minuscules, article initial retiré, lettres et chiffres seulement.
const cle = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')

function controler(d, zones) {
  const erreurs = [], parCode = new Map(d.lieux.map(l => [l.code, l]))
  const ref = new Map(zones.map(z => [z.code, z]))
  if (d.lieux.length !== 303) erreurs.push(`303 lieux attendus, ${d.lieux.length} dans le fichier`)
  if (parCode.size !== d.lieux.length) erreurs.push('codes en double dans le fichier')
  for (const l of d.lieux) {
    const z = ref.get(l.code)
    if (!z) { erreurs.push(`${l.code} (${l.nom}) absent du jeu administratif actif`); continue }
    const niveau = z.level === 'governorate' ? 'GOUVERNORAT' : 'DELEGATION'
    if (niveau !== l.niveau) erreurs.push(`${l.code} : niveau ${l.niveau} dans le fichier, ${niveau} en base`)
    if ((z.parentCode ?? null) !== (l.parentCode ?? null)) erreurs.push(`${l.code} : gouvernorat ${l.parentCode} dans le fichier, ${z.parentCode} en base`)
    if (!/^\S.{0,78}\S$/.test(l.nom)) erreurs.push(`${l.code} : nom vide ou trop long`)
  }
  for (const z of zones) if (!parCode.has(z.code)) erreurs.push(`${z.code} (${z.name}) présent en base mais absent du fichier`)
  const vues = new Map()
  for (const v of d.variantes) {
    if (!parCode.has(v.code)) erreurs.push(`variante « ${v.variante} » : code ${v.code} inconnu`)
    if (cle(v.variante) !== v.cle) erreurs.push(`variante « ${v.variante} » : clé ${v.cle} dans le fichier, ${cle(v.variante)} recalculée`)
    const l = parCode.get(v.code); if (!l) continue
    const k = `${l.niveau}|${l.parentCode}|${v.cle}`
    if (vues.has(k) && vues.get(k) !== v.code) erreurs.push(`clé « ${v.cle} » ambiguë : ${vues.get(k)} et ${v.code}`)
    vues.set(k, v.code)
  }
  return erreurs
}

// Droits du compte de l'application : la migration 20261218b les accorde ; on vérifie ensuite ce que ce compte peut
// réellement faire, car une table sans droit fait échouer chaque écran qui la lit (erreur PostgreSQL 42501).
async function droits() {
  const role = decodeURIComponent(new URL(env.DATABASE_URL).username)
  const deja = await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM_DROITS} AND finished_at IS NOT NULL`
  if (deja.length) console.log(`Droits : migration ${NOM_DROITS} déjà appliquée.`)
  else if (!appliquer) console.log(`À faire : migration ${NOM_DROITS} (droits du compte « ${role} »).`)
  else {
    await db.$transaction(async tx => {
      await tx.$executeRawUnsafe(sqlDroits.replace(/^--.*$/gm, '').trim())
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksumDroits},${NOM_DROITS},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
    })
    console.log(`Droits accordés (migration ${NOM_DROITS}).`)
  }
  const attendu = { TerritoireNom: ['SELECT'], TerritoireVariante: ['SELECT'], TerritoireNomEnseigne: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] }
  const manque = []
  for (const [table, privs] of Object.entries(attendu)) for (const p of privs) {
    const [r] = await db.$queryRawUnsafe(`SELECT CASE WHEN to_regclass('public."${table}"') IS NULL THEN false ELSE has_table_privilege($1, 'public."${table}"', $2) END AS ok`, role, p)
    if (!r.ok) manque.push(`${p} sur ${table}`)
  }
  console.log(manque.length ? `Compte « ${role} » : il manque ${manque.join(', ')}.${appliquer ? '' : ' Relancez avec --appliquer.'}` : `Compte « ${role} » : droits vérifiés (lecture des noms et variantes, lecture et écriture des noms d'enseigne).`)
  if (manque.length && appliquer) process.exitCode = 1
}

;(async () => {
  const d = JSON.parse(fs.readFileSync(DONNEES, 'utf8'))
  const zones = await db.$queryRaw`SELECT a.code, a.level, a.name, a."parentCode" FROM "AdministrativeArea" a JOIN "AdministrativeDataset" s ON s.id = a."datasetId" WHERE s.active AND a.level IN ('governorate','delegation')`
  const erreurs = controler(d, zones)
  const nG = d.lieux.filter(l => l.niveau === 'GOUVERNORAT').length, nD = d.lieux.length - nG
  console.log(`Fichier ${DONNEES} : ${nG} gouvernorats, ${nD} délégations, ${d.variantes.length} variantes. Jeu actif : ${zones.length} zones.`)
  if (erreurs.length) { console.log(`ARRÊT : ${erreurs.length} anomalie(s), rien n'est écrit.`); for (const e of erreurs.slice(0, 40)) console.log('  - ' + e); process.exitCode = 1; return }
  console.log('Contrôles : codes, niveaux, gouvernorats, clés et ambiguïtés conformes.')

  const deja = await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`
  const existantes = await db.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY(${TABLES})`
  if (deja.length) {
    const [n] = await db.$queryRaw`SELECT (SELECT COUNT(*) FROM "TerritoireNom")::int AS lieux, (SELECT COUNT(*) FROM "TerritoireVariante")::int AS variantes, (SELECT COUNT(*) FROM "TerritoireNomEnseigne")::int AS noms_enseigne`
    console.log(`Migration déjà appliquée. En base : ${n.lieux} lieux, ${n.variantes} variantes, ${n.noms_enseigne} noms d'enseigne.`); await droits(); return
  }
  if (existantes.length) { console.log('ARRÊT : des tables du référentiel existent sans migration enregistrée :', existantes.map(t => t.table_name).join(', ')); process.exitCode = 1; return }
  const etapes = sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)
  const renommes = d.lieux.filter(l => { const z = zones.find(x => x.code === l.code); return z && z.name !== l.nom })
  console.log(`À faire : migration ${NOM} (${etapes.length} instructions, tables ${TABLES.join(', ')}), puis ${d.lieux.length} lieux et ${d.variantes.length} variantes.`)
  console.log(`${renommes.length} noms par défaut diffèrent du jeu importé le 13/11, par exemple : ${renommes.slice(0, 6).map(l => `${zones.find(x => x.code === l.code).name} → ${l.nom}`).join(' ; ')}`)
  console.log('AdministrativeArea n’est pas modifiée.')
  if (!appliquer) { await droits(); console.log('Aucune écriture. Relancez avec --appliquer.'); return }

  const ordre = [...d.lieux].sort((a, b) => (a.niveau === b.niveau ? a.code.localeCompare(b.code) : a.niveau === 'GOUVERNORAT' ? -1 : 1))
  await db.$transaction(async tx => {
    for (const s of etapes) await tx.$executeRawUnsafe(s)
    for (const l of ordre) await tx.$executeRaw`INSERT INTO "TerritoireNom" ("code","niveau","parentCode","district","nom","updatedBy") VALUES (${l.code}, ${l.niveau}, ${l.parentCode}, ${l.district}, ${l.nom}, ${AUTEUR})`
    for (const v of d.variantes) await tx.$executeRaw`INSERT INTO "TerritoireVariante" ("id","code","variante","cle","source") VALUES (${randomUUID()}, ${v.code}, ${v.variante}, ${v.cle}, ${v.source})`
    await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  }, { timeout: 120_000, maxWait: 10_000 })
  const [n] = await db.$queryRaw`SELECT (SELECT COUNT(*) FROM "TerritoireNom")::int AS lieux, (SELECT COUNT(*) FROM "TerritoireVariante")::int AS variantes`
  console.log(`Référentiel appliqué : ${n.lieux} lieux, ${n.variantes} variantes.`)
  await droits()
  console.log('Lancez maintenant : npm run db:generate')
})().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => db.$disconnect())
