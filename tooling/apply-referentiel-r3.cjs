// Référentiel territorial, lot R3 : pose le code officiel du lieu sur chaque table qui ne stockait qu'un nom.
//   node tooling/apply-referentiel-r3.cjs              AFFICHE tout ce qui serait écrit, n'écrit rien
//   node tooling/apply-referentiel-r3.cjs --appliquer  migration 20261218c_referentiel_codes + écriture, une seule transaction
//                                                      puis : npm run db:generate
// Règles validées par l'utilisateur le 18/12/2026 :
//   - un point qui a des coordonnées est rattaché à la délégation qui le contient (ou la plus proche à moins de 2 km) :
//     LA POSITION FAIT FOI ; le nom saisi reste dans l'ancienne colonne jusqu'au lot R5 ;
//   - exception : une station dont la position est marquée POSITION_PAR_DEFAUT ou POSITION_A_VERIFIER (position
//     recopiée ou géocodée au chef-lieu, tooling/positions-par-defaut.cjs) GARDE SES CODES ACTUELS : ils ont été déduits
//     du nom de la station (« KORBA » → Korba), alors que sa délégation saisie est elle aussi le chef-lieu par défaut
//     (« Nabeul / Nabeul »). Délégation « à établir » (code vide) : elle reste vide, rien n'est inventé ;
//   - sans coordonnées : par le nom (noms validés, variantes reconnues, mêmes clés que src/lib/territoire/cle.ts) ;
//   - nom introuvable et pas de position : gouvernorat seul, délégation vide (ex. l'ancienne délégation « Jendouba »,
//     scindée en Jendouba Nord et Sud).
// Localités ajoutées aux variantes (indication de l'utilisateur) : Sidi Bennour → Moknine, Ouled Dhaou → Skhira.
// Les colonnes de noms existantes ne sont jamais modifiées.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { createHash, randomUUID } = require('node:crypto'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const appliquer = process.argv.includes('--appliquer')
const NOM = '20261218c_referentiel_codes'
const sql = fs.readFileSync(`prisma/migrations/${NOM}/migration.sql`, 'utf8'), checksum = createHash('sha256').update(sql).digest('hex')
const cle = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const PROCHE_M = 2000
const LOCALITES = [['DIS-03-TN-52-DE-08', 'Sidi Bennour'], ['DIS-03-TN-61-DE-14', 'Ouled Dhaou'], ['DIS-03-TN-61-DE-14', 'Dhaou']]
const POSITION_DOUTEUSE = ['POSITION_PAR_DEFAUT', 'POSITION_A_VERIFIER']
// [table, colonne gouvernorat, colonne délégation | null, coordonnées]
const CIBLES = [
  ['Station', 'gouvernorat', 'delegation', true], ['MediaPanel', 'governorat', 'delegation', true], ['MobilityHub', 'gouvernorat', null, true],
  ['DemographicDelegation', 'gouvernorat', 'delegation', false], ['DemographicCite', 'gouvernorat', 'delegation', false], ['GovernoratStat', 'name', null, false],
  ['FranchiseCandidate', 'gouvernorat', 'delegation', false], ['TerrainControleur', 'gouvernorat', 'delegation', false],
  ['Alert', 'gouvernorat', null, false], ['ZoneAlert', 'gouvernorat', null, false], ['LandIndicator', 'gouvernorat', null, false],
  ['Movement', 'gouvernorat', null, false], ['PurchasingPower', 'gouvernorat', null, false],
]

;(async () => {
  const [ds] = await db.$queryRaw`SELECT id FROM "AdministrativeDataset" WHERE active`
  const lieux = await db.$queryRaw`SELECT code, niveau, "parentCode", nom FROM "TerritoireNom"`
  const variantes = await db.$queryRaw`SELECT code, cle FROM "TerritoireVariante"`
  const parCode = new Map(lieux.map(l => [l.code, l])), index = new Map()
  const ajoute = (k, code) => { if (!k) return; const s = index.get(k) ?? new Set(); s.add(code); index.set(k, s) }
  for (const l of lieux) ajoute(cle(l.nom), l.code)
  for (const v of variantes) ajoute(v.cle, v.code)
  for (const [code, v] of LOCALITES) { if (!parCode.has(code)) throw new Error(`Localité ${v} : code ${code} inconnu`); ajoute(cle(v), code) }
  const reconnaitre = (texte, niveau, parentCode) => {
    const k = cle(texte); if (!k) return null
    const c = [...(index.get(k) ?? [])].filter(code => { const l = parCode.get(code); return l.niveau === niveau && (parentCode == null || l.parentCode === parentCode) })
    return c.length === 1 ? c[0] : null
  }
  const nom = code => code ? (parCode.get(code)?.nom ?? code) : '—'
  console.log(`Référentiel : ${lieux.length} lieux, ${variantes.length} variantes (+ ${LOCALITES.length} localités). ${appliquer ? 'APPLICATION.' : 'Essai : rien n’est écrit.'}\n`)

  const plan = [], resume = []
  for (const [table, cg, cd, gps] of CIBLES) {
    const existe = table === 'Station' || (await db.$queryRawUnsafe(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = 'governorateCode'`, table)).length > 0
    const lignes = await db.$queryRawUnsafe(`SELECT t.id, t."${cg}" AS g, ${cd ? `t."${cd}"` : 'NULL'} AS d
      ${existe ? `, t."governorateCode" AS "avantG"${cd ? ', t."delegationCode" AS "avantD"' : ''}` : ''}
      ${table === 'Station' ? ', t.code AS "codeStation", t.name AS "nomStation", t."territoryCheck" AS controle, t.lat, t.lng' : ''} FROM "${table}" t`)
    if (gps) {
      const pos = await db.$queryRawUnsafe(`
        WITH pts AS (SELECT id, ST_SetSRID(ST_MakePoint(lng, lat), 4326) AS p FROM "${table}" WHERE lat IS NOT NULL AND lng IS NOT NULL),
        dedans AS (SELECT DISTINCT ON (pts.id) pts.id, a.code FROM pts JOIN "AdministrativeArea" a
                   ON a."datasetId" = $1 AND a.level = 'delegation' AND ST_Contains(a.geometry, pts.p) ORDER BY pts.id, a.code),
        dehors AS (SELECT pts.* FROM pts WHERE NOT EXISTS (SELECT 1 FROM dedans d WHERE d.id = pts.id)),
        proche AS (SELECT DISTINCT ON (x.id) x.id, a.code, ST_Distance(a.geometry::geography, x.p::geography) AS m FROM dehors x JOIN "AdministrativeArea" a
                   ON a."datasetId" = $1 AND a.level = 'delegation' AND ST_DWithin(a.geometry, x.p, 0.03) ORDER BY x.id, ST_Distance(a.geometry::geography, x.p::geography))
        SELECT id, code FROM dedans UNION ALL SELECT id, code FROM proche WHERE m <= ${PROCHE_M}`, ds.id)
      const parId = new Map(pos.map(x => [x.id, x.code]))
      for (const r of lignes) r.gpsD = parId.get(r.id) ?? null
    }
    const stats = { lignes: lignes.length, parPosition: 0, parNom: 0, conserves: 0, gouvSeul: 0, sansGouv: 0, positionDouteuse: 0, changements: 0 }, maj = [], exemples = []
    for (const r of lignes) {
      const douteuse = table === 'Station' && POSITION_DOUTEUSE.includes(r.controle)
      if (douteuse) stats.positionDouteuse++
      const nomG = reconnaitre(r.g, 'GOUVERNORAT'), nomD = cd ? reconnaitre(r.d, 'DELEGATION', nomG) : null
      let g, d, methode
      if (douteuse && r.avantG) { g = r.avantG; d = r.avantD ?? null; methode = 'codes conservés' }
      else if (r.gpsD && !douteuse) { d = cd ? r.gpsD : null; g = parCode.get(r.gpsD).parentCode; methode = 'position' }
      else { g = nomG ?? (nomD ? parCode.get(nomD).parentCode : null); d = nomD; methode = 'nom' }
      if (!g && r.gpsD) { d = cd ? r.gpsD : null; g = parCode.get(r.gpsD).parentCode; methode = 'position (dernier recours)' }
      if (methode.startsWith('position')) stats.parPosition++; else if (methode === 'codes conservés') stats.conserves++; else stats.parNom++
      if (cd && g && !d) stats.gouvSeul++
      if (!g) stats.sansGouv++
      const change = !existe || r.avantG !== g || (cd && r.avantD !== d)
      if (change) { stats.changements++; maj.push([r.id, g, cd ? d : null]) }
      const nomDiffere = methode.startsWith('position') && ((nomG && nomG !== g) || (cd && r.d && nomD !== d))
      if ((existe && change) || nomDiffere || (cd && g && !d) || !g)
        exemples.push(`${r.codeStation ? r.codeStation + ' ' + (r.nomStation ?? '') : r.id.slice(0, 10)} · saisi « ${r.g ?? '—'}${cd ? ' / ' + (r.d ?? '—') : ''} »`
          + (existe ? ` · code avant ${nom(r.avantG)}${cd ? ' / ' + nom(r.avantD) : ''}` : '') + ` → ${nom(g)}${cd ? ' / ' + nom(d) : ''} (par ${methode}${douteuse ? ', position ' + r.controle : ''}${r.lat != null ? `, ${Number(r.lat).toFixed(5)},${Number(r.lng).toFixed(5)}` : ''})`)
    }
    plan.push({ table, cd: !!cd, maj }); resume.push([table, stats])
    console.log(`${table.padEnd(22)} ${String(stats.lignes).padStart(4)} lignes · par position ${stats.parPosition} · par nom ${stats.parNom}${stats.positionDouteuse ? ` · codes conservés (position douteuse) ${stats.conserves} sur ${stats.positionDouteuse}` : ''} · gouvernorat seul ${stats.gouvSeul} · sans gouvernorat ${stats.sansGouv} · lignes à écrire ${stats.changements}`)
    for (const e of exemples.slice(0, 150)) console.log('    ' + e)
    if (exemples.length > 150) console.log(`    … et ${exemples.length - 150} autres`)
  }
  // Zones JSON du vivier et des bureaux : noms de gouvernorats → codes.
  const zones = []
  for (const table of ['TerrainControleur', 'TerrainBureau']) {
    const lignes = await db.$queryRawUnsafe(`SELECT id, zones FROM "${table}"`)
    let inconnues = 0
    for (const r of lignes) { const codes = (Array.isArray(r.zones) ? r.zones : []).map(z => reconnaitre(String(z), 'GOUVERNORAT')); inconnues += codes.filter(c => !c).length; zones.push([table, r.id, codes.filter(Boolean)]) }
    console.log(`${table}.zones → zonesCodes : ${lignes.length} lignes, ${inconnues} zone(s) non reconnue(s)`)
  }
  const sansGouv = resume.reduce((n, [, s]) => n + s.sansGouv, 0)
  if (sansGouv) { console.log(`\nARRÊT : ${sansGouv} ligne(s) sans gouvernorat, rien n'est écrit.`); process.exitCode = 1; return }
  if (!appliquer) { console.log('\nAucune écriture. Relancez avec --appliquer.'); return }

  const deja = await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${NOM} AND finished_at IS NOT NULL`
  await db.$transaction(async tx => {
    if (!deja.length) for (const s of sql.split('-- @@').map(v => v.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await tx.$executeRawUnsafe(s)
    for (const [code, v] of LOCALITES) await tx.$executeRaw`INSERT INTO "TerritoireVariante" ("id","code","variante","cle","source") VALUES (${randomUUID()}, ${code}, ${v}, ${cle(v)}, 'USAGE') ON CONFLICT ("code","cle") DO NOTHING`
    for (const { table, cd, maj } of plan) {
      if (!maj.length) continue
      const ids = maj.map(m => m[0]), gs = maj.map(m => m[1]), ds_ = maj.map(m => m[2])
      await tx.$executeRawUnsafe(`UPDATE "${table}" t SET "governorateCode" = v.g${cd ? ', "delegationCode" = v.d' : ''}
        FROM unnest($1::text[], $2::text[], $3::text[]) AS v(id, g, d) WHERE t.id = v.id`, ids, gs, ds_)
    }
    for (const [table, id, codes] of zones) await tx.$executeRawUnsafe(`UPDATE "${table}" SET "zonesCodes" = $1::jsonb WHERE id = $2`, JSON.stringify(codes), id)
    if (!deja.length) await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${NOM},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`
  }, { timeout: 180_000, maxWait: 10_000 })
  console.log('\nÉcrit. Contrôle :')
  for (const [table, , cd] of CIBLES) {
    const [c] = await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE "governorateCode" IS NULL)::int AS g${cd ? ', COUNT(*) FILTER (WHERE "delegationCode" IS NULL)::int AS d' : ''} FROM "${table}"`)
    console.log(`  ${table.padEnd(22)} ${c.n} lignes · sans code de gouvernorat ${c.g}${cd ? ` · sans code de délégation ${c.d}` : ''}`)
  }
  console.log('Lancez maintenant : npm run db:generate')
})().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => db.$disconnect())
