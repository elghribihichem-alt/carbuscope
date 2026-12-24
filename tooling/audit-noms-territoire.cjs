// Audit des noms de lieux (gouvernorats, délégations) stockés en texte dans le SaaS — LECTURE SEULE, aucune écriture en base.
//   node tooling/audit-noms-territoire.cjs
// Compare chaque valeur au référentiel administratif actif (AdministrativeArea) et la classe :
//   exact       : identique au nom du référentiel
//   equivalent  : même lieu écrit autrement (casse, accents, espaces, article « La/El/Le », alias connu) → à réécrire
//   inconnu     : aucun lieu du référentiel ne correspond → à examiner à la main
// Écrit le détail dans tmp/audit-noms-territoire.json et affiche le résumé par table.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })

const cle = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const cleLieu = s => cle(s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, ''))
// Écritures courantes d'un même gouvernorat (clé → clé du nom de référence).
const ALIAS_GOUV = { medenin: 'medenine', mednine: 'medenine', kebelli: 'kebili', sidibouzaid: 'sidibouzid', manouba: 'manouba', benarous: 'benarous', munastir: 'monastir', soussa: 'sousse', tataouin: 'tataouine' }

// [table, colonne gouvernorat, colonne délégation | null]
const CIBLES = [
  ['Station', 'gouvernorat', 'delegation'], ['ShadowPoint', 'gouvernorat', 'delegation'], ['MediaPanel', 'governorat', 'delegation'],
  ['DemographicDelegation', 'gouvernorat', 'delegation'], ['DemographicCite', 'gouvernorat', 'delegation'], ['FranchiseCandidate', 'gouvernorat', 'delegation'],
  ['TerrainControleur', 'gouvernorat', 'delegation'], ['MobilityHub', 'gouvernorat', null], ['Alert', 'gouvernorat', null], ['ZoneAlert', 'gouvernorat', null],
  ['LandIndicator', 'gouvernorat', null], ['Movement', 'gouvernorat', null], ['PurchasingPower', 'gouvernorat', null],
]

;(async () => {
  const ds = await db.$queryRawUnsafe(`SELECT id, source, "receivedOn" FROM "AdministrativeDataset" WHERE active`)
  if (ds.length !== 1) throw new Error(`Un seul jeu administratif actif attendu, trouvé : ${ds.length}`)
  const zones = await db.$queryRawUnsafe(`SELECT level, code, name, "parentCode" FROM "AdministrativeArea" WHERE "datasetId" = $1 AND level IN ('governorate','delegation')`, ds[0].id)
  const govs = zones.filter(z => z.level === 'governorate'), dels = zones.filter(z => z.level === 'delegation')
  const govParCle = new Map(govs.map(g => [cleLieu(g.name), g]))
  for (const [a, b] of Object.entries(ALIAS_GOUV)) { const g = govParCle.get(b); if (g && !govParCle.has(a)) govParCle.set(a, g) }
  const delsParGov = new Map(govs.map(g => [g.code, new Map()]))
  for (const d of dels) delsParGov.get(d.parentCode)?.set(cleLieu(d.name), d)
  const toutesDels = new Map(); for (const d of dels) { const k = cleLieu(d.name); toutesDels.set(k, [...(toutesDels.get(k) ?? []), d]) }

  const resoudreGouv = v => { if (v == null || v === '') return { etat: 'vide' }; const g = govParCle.get(cleLieu(v)); return !g ? { etat: 'inconnu' } : { etat: g.name === v ? 'exact' : 'equivalent', ref: g } }

  const rapport = { jeu: ds[0], referentiel: { gouvernorats: govs.length, delegations: dels.length }, tables: {} }
  console.log(`Référentiel actif : ${ds[0].source} (${String(ds[0].receivedOn).slice(0, 10)}) — ${govs.length} gouvernorats, ${dels.length} délégations\n`)
  console.log('Table'.padEnd(24) + 'Lignes'.padStart(8) + ' | Gouv. exact  équiv. inconnu  vide | Délég. exact  équiv. inconnu  vide')

  for (const [table, cg, cd] of CIBLES) {
    let lignes
    try {
      lignes = await db.$queryRawUnsafe(`SELECT "${cg}" AS g, ${cd ? `"${cd}"` : 'NULL'} AS d, COUNT(*)::int AS n FROM "${table}" GROUP BY 1, 2`)
    } catch (e) { rapport.tables[table] = { erreur: e.message.split('\n').pop() }; console.log(table.padEnd(24) + ' illisible : ' + rapport.tables[table].erreur); continue }
    const t = { lignes: 0, gouv: { exact: 0, equivalent: 0, inconnu: 0, vide: 0 }, deleg: cd ? { exact: 0, equivalent: 0, inconnu: 0, vide: 0, autreGouvernorat: 0 } : null, aReecrire: {}, inconnus: {} }
    for (const { g, d, n } of lignes) {
      t.lignes += n
      const rg = resoudreGouv(g); t.gouv[rg.etat] += n
      if (rg.etat === 'equivalent') t.aReecrire[`gouv: ${g} → ${rg.ref.name}`] = (t.aReecrire[`gouv: ${g} → ${rg.ref.name}`] ?? 0) + n
      if (rg.etat === 'inconnu') t.inconnus[`gouv: ${g}`] = (t.inconnus[`gouv: ${g}`] ?? 0) + n
      if (!cd) continue
      if (d == null || d === '') { t.deleg.vide += n; continue }
      const ref = rg.ref ? delsParGov.get(rg.ref.code)?.get(cleLieu(d)) : null
      if (ref) {
        const etat = ref.name === d ? 'exact' : 'equivalent'; t.deleg[etat] += n
        if (etat === 'equivalent') t.aReecrire[`délég: ${d} → ${ref.name} (${rg.ref.name})`] = (t.aReecrire[`délég: ${d} → ${ref.name} (${rg.ref.name})`] ?? 0) + n
      } else {
        t.deleg.inconnu += n
        const ailleurs = toutesDels.get(cleLieu(d))
        if (ailleurs) t.deleg.autreGouvernorat += n
        const k = `délég: ${d} (${g ?? '—'})${ailleurs ? ` · existe dans : ${ailleurs.map(x => govs.find(y => y.code === x.parentCode)?.name).join(', ')}` : ''}`
        t.inconnus[k] = (t.inconnus[k] ?? 0) + n
      }
    }
    rapport.tables[table] = t
    const f = o => o ? `${String(o.exact).padStart(6)} ${String(o.equivalent).padStart(7)} ${String(o.inconnu).padStart(8)} ${String(o.vide).padStart(5)}` : '        —'.padEnd(29)
    console.log(table.padEnd(24) + String(t.lignes).padStart(8) + ' |      ' + f(t.gouv) + ' |       ' + f(t.deleg))
  }

  // Station : les codes officiels déjà stockés concordent-ils avec les noms ?
  try {
    const [s] = await db.$queryRawUnsafe(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE s."governorateCode" IS NULL)::int AS sans_code_gouv,
        COUNT(*) FILTER (WHERE s."delegationCode" IS NULL)::int AS sans_code_deleg,
        COUNT(*) FILTER (WHERE g.name IS NOT NULL AND g.name <> s.gouvernorat)::int AS gouv_nom_different_du_code,
        COUNT(*) FILTER (WHERE d.name IS NOT NULL AND d.name <> s.delegation)::int AS deleg_nom_different_du_code
      FROM "Station" s
      LEFT JOIN "AdministrativeArea" g ON g."datasetId" = $1 AND g.code = s."governorateCode"
      LEFT JOIN "AdministrativeArea" d ON d."datasetId" = $1 AND d.code = s."delegationCode"`, ds[0].id)
    rapport.stationCodes = s
    console.log(`\nStation, codes officiels : ${JSON.stringify(s)}`)
  } catch (e) { rapport.stationCodes = { erreur: e.message.split('\n').pop() } }

  fs.mkdirSync('tmp', { recursive: true })
  fs.writeFileSync('tmp/audit-noms-territoire.json', JSON.stringify(rapport, null, 2))
  console.log('\nDétail (valeurs à réécrire et inconnues, avec leurs comptes) : tmp/audit-noms-territoire.json')
})().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => db.$disconnect())
