// Référentiel territorial, lot R3 — ESSAI EN LECTURE SEULE : aucune écriture en base.
//   node tooling/essai-referentiel-r3.cjs
// Pour chaque ligne des tables qui stockent un lieu en texte, cherche le code officiel :
//   1. par le nom (noms par défaut + variantes reconnues, même règle de clé que src/lib/territoire/cle.ts) ;
//   2. par la position GPS quand la table en a une (délégation qui contient le point, sinon la plus proche à moins de 2 km).
// Puis classe la ligne :
//   NOM_ET_GPS  le nom et la position désignent le même lieu      NOM   seul le nom est disponible et reconnu
//   GPS         nom absent ou non reconnu, la position tranche     CONFLIT  le nom et la position désignent deux lieux
//   AMBIGU      le nom désigne plusieurs lieux, sans position      ORPHELIN rien ne permet de rattacher
// Résumé à l'écran, détail des conflits, ambiguïtés et orphelins dans tmp/essai-referentiel-r3.json.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const cle = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const PROCHE_M = 2000

// [table, colonne gouvernorat, colonne délégation | null, a des coordonnées lat/lng]
const CIBLES = [
  ['Station', 'gouvernorat', 'delegation', true], ['MediaPanel', 'governorat', 'delegation', true], ['MobilityHub', 'gouvernorat', null, true],
  ['DemographicDelegation', 'gouvernorat', 'delegation', false], ['DemographicCite', 'gouvernorat', 'delegation', false], ['GovernoratStat', 'name', null, false],
  ['FranchiseCandidate', 'gouvernorat', 'delegation', false], ['TerrainControleur', 'gouvernorat', 'delegation', false],
  ['Alert', 'gouvernorat', null, false], ['ZoneAlert', 'gouvernorat', null, false], ['LandIndicator', 'gouvernorat', null, false],
  ['Movement', 'gouvernorat', null, false], ['PurchasingPower', 'gouvernorat', null, false],
]
const ZONES_JSON = [['TerrainControleur', 'zones'], ['TerrainBureau', 'zones']]

;(async () => {
  const [ds] = await db.$queryRaw`SELECT id FROM "AdministrativeDataset" WHERE active`
  const lieux = await db.$queryRaw`SELECT code, niveau, "parentCode", nom FROM "TerritoireNom"`
  const variantes = await db.$queryRaw`SELECT code, cle FROM "TerritoireVariante"`
  const parCode = new Map(lieux.map(l => [l.code, l])), index = new Map()
  const ajoute = (k, code) => { if (!k) return; const s = index.get(k) ?? new Set(); s.add(code); index.set(k, s) }
  for (const l of lieux) ajoute(cle(l.nom), l.code)
  for (const v of variantes) ajoute(v.cle, v.code)
  const reconnaitre = (texte, niveau, parentCode) => {
    const k = cle(texte); if (!k) return { etat: 'VIDE' }
    const c = [...(index.get(k) ?? [])].filter(code => { const l = parCode.get(code); return l.niveau === niveau && (parentCode === undefined || l.parentCode === parentCode) })
    return c.length === 1 ? { etat: 'OK', code: c[0] } : { etat: c.length ? 'AMBIGU' : 'INCONNU', candidats: c }
  }
  const nom = code => parCode.get(code)?.nom ?? code
  console.log(`Référentiel : ${lieux.length} lieux, ${variantes.length} variantes. Rien n'est écrit.\n`)
  const t0 = Date.now()
  console.log('Table'.padEnd(22) + 'Lignes'.padStart(7) + ' | Gouvernorat : NOM+GPS   NOM   GPS CONFLIT AMBIGU ORPHELIN | Délégation : NOM+GPS   NOM   GPS CONFLIT AMBIGU ORPHELIN VIDE')
  const rapport = { tables: {}, zones: {}, station: null }

  for (const [table, cg, cd, gps] of CIBLES) {
    const lignes = await db.$queryRawUnsafe(`SELECT t.id, t."${cg}" AS g, ${cd ? `t."${cd}"` : 'NULL'} AS d
      ${table === 'Station' ? ', t."governorateCode" AS "codeG", t."delegationCode" AS "codeD"' : ''} FROM "${table}" t`)
    if (gps) {
      // Une jointure indexée pour « dans la délégation », puis la distance seulement pour les rares points restés dehors.
      const pos = await db.$queryRawUnsafe(`
        WITH pts AS (SELECT id, ST_SetSRID(ST_MakePoint(lng, lat), 4326) AS p FROM "${table}" WHERE lat IS NOT NULL AND lng IS NOT NULL),
        dedans AS (SELECT DISTINCT ON (pts.id) pts.id, a.code FROM pts JOIN "AdministrativeArea" a
                   ON a."datasetId" = $1 AND a.level = 'delegation' AND ST_Contains(a.geometry, pts.p) ORDER BY pts.id, a.code),
        dehors AS (SELECT pts.* FROM pts WHERE NOT EXISTS (SELECT 1 FROM dedans d WHERE d.id = pts.id)),
        proche AS (SELECT DISTINCT ON (x.id) x.id, a.code, ST_Distance(a.geometry::geography, x.p::geography) AS m FROM dehors x JOIN "AdministrativeArea" a
                   ON a."datasetId" = $1 AND a.level = 'delegation' AND ST_DWithin(a.geometry, x.p, 0.03) ORDER BY x.id, ST_Distance(a.geometry::geography, x.p::geography))
        SELECT d.id, d.code AS dedans, NULL::text AS proche FROM dedans d
        UNION ALL SELECT id, NULL, code FROM proche WHERE m <= ${PROCHE_M}`, ds.id)
      const parId = new Map(pos.map(x => [x.id, x]))
      for (const r of lignes) { const x = parId.get(r.id); r.dedans = x?.dedans ?? null; r.proche = x?.proche ?? null }
    }
    const cpt = { g: {}, d: {} }, inc = (o, k) => { o[k] = (o[k] ?? 0) + 1 }, details = []
    let stationAccord = { gouv: 0, deleg: 0, gouvDiff: 0, delegDiff: 0, sansCodeAvant: 0 }
    for (const r of lignes) {
      const gpsDel = gps ? (r.dedans ?? r.proche ?? null) : null, gpsGouv = gpsDel ? parCode.get(gpsDel)?.parentCode : null
      // Gouvernorat
      const ng = reconnaitre(r.g, 'GOUVERNORAT')
      let gouv = null, eg
      if (ng.etat === 'OK') { gouv = ng.code; eg = gpsGouv ? (gpsGouv === ng.code ? 'NOM+GPS' : 'CONFLIT') : 'NOM' }
      else if (gpsGouv) { gouv = gpsGouv; eg = 'GPS' }
      else eg = ng.etat === 'AMBIGU' ? 'AMBIGU' : 'ORPHELIN'
      inc(cpt.g, eg)
      // Délégation
      let deleg = null, ed = null
      if (cd) {
        const nd = r.d ? reconnaitre(r.d, 'DELEGATION', ng.etat === 'OK' ? ng.code : (gpsGouv ?? undefined)) : { etat: 'VIDE' }
        if (nd.etat === 'OK') { deleg = nd.code; ed = gpsDel ? (gpsDel === nd.code ? 'NOM+GPS' : 'CONFLIT') : 'NOM' }
        else if (gpsDel) { deleg = gpsDel; ed = 'GPS' }
        else ed = nd.etat === 'VIDE' ? 'VIDE' : nd.etat === 'AMBIGU' ? 'AMBIGU' : 'ORPHELIN'
        inc(cpt.d, ed)
      }
      if (['CONFLIT', 'AMBIGU', 'ORPHELIN'].includes(eg) || ['CONFLIT', 'AMBIGU', 'ORPHELIN'].includes(ed) || (ed === 'GPS' && r.d))
        details.push({ id: r.id, gouvernorat: r.g, delegation: r.d, etatGouv: eg, etatDeleg: ed, parNom: ng.code ? nom(ng.code) : null, parGps: gpsDel ? `${nom(gpsDel)} (${nom(gpsGouv)})${r.dedans ? '' : ' à moins de 2 km'}` : null, retenu: { gouv: gouv && nom(gouv), deleg: deleg && nom(deleg) } })
      if (table === 'Station') {
        if (!r.codeD) stationAccord.sansCodeAvant++
        if (r.codeG) r.codeG === gouv ? stationAccord.gouv++ : stationAccord.gouvDiff++
        if (r.codeD) r.codeD === deleg ? stationAccord.deleg++ : stationAccord.delegDiff++
      }
    }
    rapport.tables[table] = { lignes: lignes.length, gouvernorat: cpt.g, delegation: cd ? cpt.d : null, details }
    if (table === 'Station') rapport.station = stationAccord
    const f = (o, vide) => ['NOM+GPS', 'NOM', 'GPS', 'CONFLIT', 'AMBIGU', 'ORPHELIN', ...(vide ? ['VIDE'] : [])].map((k, i) => String(o?.[k] ?? 0).padStart([7, 5, 5, 7, 6, 8, 4][i])).join(' ')
    console.log(table.padEnd(22) + String(lignes.length).padStart(7) + ' |              ' + f(cpt.g) + ' |             ' + (cd ? f(cpt.d, true) : '—'))
  }

  for (const [table, col] of ZONES_JSON) {
    const lignes = await db.$queryRawUnsafe(`SELECT id, "${col}" AS z FROM "${table}"`)
    let total = 0, ok = 0; const inconnues = {}
    for (const r of lignes) for (const z of (Array.isArray(r.z) ? r.z : [])) { total++; const x = reconnaitre(String(z), 'GOUVERNORAT'); if (x.etat === 'OK') ok++; else inconnues[z] = (inconnues[z] ?? 0) + 1 }
    rapport.zones[`${table}.${col}`] = { lignes: lignes.length, valeurs: total, reconnues: ok, inconnues }
    console.log(`${table}.${col} : ${lignes.length} lignes, ${total} gouvernorats cités, ${ok} reconnus${Object.keys(inconnues).length ? ', inconnus : ' + JSON.stringify(inconnues) : ''}`)
  }
  const s = rapport.station
  console.log(`\nStation, codes déjà enregistrés : gouvernorat identique ${s.gouv}, différent ${s.gouvDiff} ; délégation identique ${s.deleg}, différente ${s.delegDiff} ; sans code de délégation avant : ${s.sansCodeAvant}.`)
  fs.mkdirSync('tmp', { recursive: true })
  fs.writeFileSync('tmp/essai-referentiel-r3.json', JSON.stringify(rapport, null, 2))
  console.log(`Détail (conflits, ambiguïtés, orphelins, rattachements par la position) : tmp/essai-referentiel-r3.json — ${((Date.now() - t0) / 1000).toFixed(1)} s`)
})().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => db.$disconnect())
