// Rattache chaque station à son territoire par jointure spatiale PostGIS.
//
// Le référentiel porte aujourd'hui un gouvernorat et une délégation saisis en texte
// libre : 174 stations sont sans gouvernorat et 809 sur 809 sans délégation. Le
// découpage administratif est pourtant en base, avec ses polygones. Ce script
// confronte les deux, signale les coordonnées qui ne tombent dans aucun territoire,
// puis écrit les noms officiels.
//
//   node tooling/rattachement-spatial.mjs            diagnostic, n'écrit rien
//   node tooling/rattachement-spatial.mjs --apply    écrit gouvernorat et délégation
//   node tooling/rattachement-spatial.mjs --csv      exporte le détail ligne à ligne
//
// Sauvegarder avant --apply : node tooling/create-postgresql-backup.ts

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const lire = f => (existsSync(f) ? parseEnv(readFileSync(f, 'utf8')) : {})
const suivi = lire('.env')
for (const [c, v] of Object.entries({ ...suivi, ...lire('.env.local') })) {
  if (process.env[c] === undefined || process.env[c] === suivi[c]) process.env[c] = v
}
const { PrismaClient } = await import('@prisma/client')

const APPLY = process.argv.includes('--apply')
const EXPORT = process.argv.includes('--csv')
const AUTEUR = 'Plateforme BLACK BARIL'
const db = new PrismaClient()

const sansAccent = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase()
// « Le Kef » et « Kef » désignent le même territoire : une variante d'écriture
// n'est pas un désaccord de position.
const nomCanon = s => sansAccent(s).replace(/^(LE|LA|EL)\s+/, '').replace(/[^A-Z]/g, '')

async function main() {
  // 1. Quel découpage est actif, et que contient-il ?
  const jeux = await db.$queryRaw`
    SELECT d."id", d."source", d."active", d."receivedOn",
           COUNT(a.*)::int AS zones,
           COUNT(a.*) FILTER (WHERE a."geometry" IS NOT NULL)::int AS avec_geometrie
    FROM "AdministrativeDataset" d
    LEFT JOIN "AdministrativeArea" a ON a."datasetId" = d."id"
    GROUP BY d."id", d."source", d."active", d."receivedOn"
    ORDER BY d."active" DESC, d."receivedOn" DESC`
  if (!jeux.length) {
    console.error('Aucun découpage administratif en base. Importer le GeoJSON avant ce script.')
    process.exit(1)
  }
  console.log('Découpages présents :')
  for (const j of jeux) console.log(`  ${j.active ? '[actif] ' : '        '}${j.id} · ${j.source} · ${j.zones} zones (${j.avec_geometrie} avec géométrie)`)
  const actif = jeux.find(j => j.active)
  if (!actif) { console.error('\nAucun découpage marqué actif.'); process.exit(1) }

  const niveaux = await db.$queryRaw`
    SELECT "level", COUNT(*)::int AS n FROM "AdministrativeArea"
    WHERE "datasetId" = ${actif.id} GROUP BY "level" ORDER BY n`
  console.log(`\nNiveaux du découpage actif : ${niveaux.map(n => `${n.level} (${n.n})`).join(' · ')}`)

  // 2. Jointure spatiale. Une ligne par couple station / zone contenante.
  const lignes = await db.$queryRaw`
    SELECT s."id", s."code", s."name", s."lat", s."lng",
           s."gouvernorat" AS gouvernorat_actuel, s."delegation" AS delegation_actuelle,
           b."name" AS enseigne,
           a."level", a."code" AS zone_code, a."name" AS zone_nom
    FROM "Station" s
    LEFT JOIN "Brand" b ON b."id" = s."brandId"
    LEFT JOIN "AdministrativeArea" a
      ON a."datasetId" = ${actif.id}
     AND s."location" IS NOT NULL
     AND ST_Contains(a."geometry", s."location"::geometry)
    ORDER BY s."code"`

  const stations = new Map()
  for (const l of lignes) {
    let s = stations.get(l.id)
    if (!s) { s = { ...l, zones: {} }; stations.set(l.id, s) }
    if (l.level) s.zones[String(l.level).toUpperCase()] = { code: l.zone_code, nom: l.zone_nom }
  }
  const toutes = [...stations.values()]
  // Les niveaux peuvent être nommés en français ou en anglais selon le jeu importé.
  const presents = [...new Set(lignes.map(l => l.level).filter(Boolean).map(l => String(l).toUpperCase()))]
  const cle = (...motifs) => presents.find(l => motifs.some(m => l.includes(m)))
  const NIV_DIS = cle('DISTRICT'), NIV_GOU = cle('GOUVERNORAT', 'GOVERNORATE', 'GOUV'), NIV_DEL = cle('DELEGATION', 'DELEG')
  console.log(`Niveaux reconnus : district=${NIV_DIS ?? 'absent'} · gouvernorat=${NIV_GOU ?? 'absent'} · délégation=${NIV_DEL ?? 'absent'}`)

  const horsZone = toutes.filter(s => !Object.keys(s.zones).length)
  const avecDeleg = toutes.filter(s => NIV_DEL && s.zones[NIV_DEL])
  const avecGouv = toutes.filter(s => NIV_GOU && s.zones[NIV_GOU])

  console.log(`\nStations : ${toutes.length}`)
  console.log(`  rattachées à une délégation : ${avecDeleg.length}`)
  console.log(`  rattachées à un gouvernorat : ${avecGouv.length}`)
  console.log(`  hors de tout territoire     : ${horsZone.length}   <-- coordonnées à vérifier`)

  if (horsZone.length) {
    console.log('\nStations hors découpage :')
    for (const s of horsZone.slice(0, 25)) {
      console.log(`  ${s.code}  ${s.name}  (${s.enseigne ?? '?'})  ${Number(s.lat).toFixed(5)}, ${Number(s.lng).toFixed(5)}`)
    }
    if (horsZone.length > 25) console.log(`  … et ${horsZone.length - 25} autres`)
  }

  // 3. Le texte libre contredit-il la géométrie ?
  const variantes = [], desaccords = []
  for (const st of avecGouv) {
    const actuel = sansAccent(st.gouvernorat_actuel)
    if (!actuel || /NON RENSEIGN/.test(actuel)) continue
    const geo = st.zones[NIV_GOU].nom
    if (actuel === sansAccent(geo)) continue
    if (nomCanon(st.gouvernorat_actuel) === nomCanon(geo)) { variantes.push({ st, geo }); continue }
    desaccords.push(st)
  }
  if (variantes.length) {
    const paires = [...new Set(variantes.map(v => `\u00ab ${v.st.gouvernorat_actuel} \u00bb = \u00ab ${v.geo} \u00bb`))]
    console.log(`\nVariantes d'\u00e9criture, m\u00eame territoire : ${variantes.length} station(s) \u00b7 ${paires.join(' \u00b7 ')}`)
  }

  // Distance de la station au polygone du gouvernorat qu'elle revendique :
  // quelques kilomètres = limite administrative, des dizaines = coordonnée fausse.
  const zonesGouv = await db.$queryRaw`
    SELECT "code", "name" FROM "AdministrativeArea"
    WHERE "datasetId" = ${actif.id} AND UPPER("level") = ${NIV_GOU}`
  const parNomZone = new Map(zonesGouv.map(z => [nomCanon(z.name), z.code]))
  for (const st of desaccords) {
    const code = parNomZone.get(nomCanon(st.gouvernorat_actuel))
    if (!code) { st.ecart_km = null; continue }
    const r = await db.$queryRaw`
      SELECT ST_Distance(a."geometry"::geography, s."location")::int AS m
      FROM "AdministrativeArea" a, "Station" s
      WHERE a."datasetId" = ${actif.id} AND a."code" = ${code} AND s."id" = ${st.id}`
    st.ecart_km = r.length ? Math.round(Number(r[0].m) / 100) / 10 : null
  }
  desaccords.sort((a, b) => (b.ecart_km ?? -1) - (a.ecart_km ?? -1))
  const graves = desaccords.filter(st => (st.ecart_km ?? 0) >= 15)
  console.log(`\nD\u00e9saccords r\u00e9els : ${desaccords.length}  (dont ${graves.length} \u00e0 plus de 15 km du territoire revendiqu\u00e9)`)
  for (const st of desaccords.slice(0, 25)) {
    const d = st.ecart_km === null ? 'territoire inconnu' : st.ecart_km === 0 ? 'limitrophe' : `${st.ecart_km} km`
    const marque = (st.ecart_km ?? 0) >= 15 ? '  <-- coordonn\u00e9e suspecte' : ''
    console.log(`  ${d.padStart(18)}  ${st.code}  ${st.name}  \u00ab ${st.gouvernorat_actuel} \u00bb -> \u00ab ${st.zones[NIV_GOU].nom} \u00bb${marque}`)
  }
  if (desaccords.length > 25) console.log(`  \u2026 et ${desaccords.length - 25} autres`)

  // 4. Répartition obtenue
  const parGouv = {}
  for (const s of avecGouv) {
    const g = s.zones[NIV_GOU].nom
    parGouv[g] = (parGouv[g] || 0) + 1
  }
  console.log(`\nGouvernorats couverts : ${Object.keys(parGouv).length}`)

  if (EXPORT) {
    mkdirSync('local-recovery', { recursive: true })
    const h = new Date().toISOString().replace(/[:.]/g, '-')
    const f = `local-recovery/rattachement-${h}.csv`
    const esc = v => String(v ?? '').replace(/[;\r\n]/g, ' ')
    const corps = toutes.map(s => [
      s.code, s.name, s.enseigne, s.lat, s.lng,
      s.gouvernorat_actuel, s.delegation_actuelle,
      NIV_DIS && s.zones[NIV_DIS] ? s.zones[NIV_DIS].code : '',
      NIV_GOU && s.zones[NIV_GOU] ? s.zones[NIV_GOU].nom : '',
      NIV_DEL && s.zones[NIV_DEL] ? s.zones[NIV_DEL].nom : '',
      Object.keys(s.zones).length ? '' : 'HORS DECOUPAGE',
    ].map(esc).join(';'))
    writeFileSync(f, ['code;nom;enseigne;lat;lng;gouvernorat_saisi;delegation_saisie;district_geo;gouvernorat_geo;delegation_geo;alerte', ...corps].join('\n') + '\n', 'utf8')
    console.log(`\nDétail exporté : ${f}`)
  }

  // Les positions douteuses ne doivent pas être légitimées par le rattachement :
  // elles sont rattachées pour que l'analyse territoriale fonctionne, mais versées
  // à une file de vérification terrain.
  if (graves.length || horsZone.length) {
    mkdirSync('local-recovery', { recursive: true })
    const hh = new Date().toISOString().replace(/[:.]/g, '-')
    const f = `local-recovery/positions-a-verifier-${hh}.csv`
    const esc = v => String(v ?? '').replace(/[;\r\n]/g, ' ')
    const corps = [
      ...graves.map(st => [st.code, st.name, st.enseigne, st.lat, st.lng, st.gouvernorat_actuel, st.zones[NIV_GOU].nom, `${st.ecart_km} km`, 'gouvernorat inscrit eloigne de la position'].map(esc).join(';')),
      ...horsZone.map(st => [st.code, st.name, st.enseigne, st.lat, st.lng, st.gouvernorat_actuel, '', '', 'hors de tout territoire'].map(esc).join(';')),
    ]
    writeFileSync(f, ['code;nom;enseigne;lat;lng;gouvernorat_inscrit;gouvernorat_geographique;ecart;motif', ...corps].join('\n') + '\n', 'utf8')
    console.log(`\nFile de verification terrain : ${f}  (${corps.length} station(s))`)
  }

  if (!APPLY) { console.log('\nDiagnostic seul. Relancer avec --apply pour écrire.'); return }

  let maj = 0
  for (const s of toutes) {
    const g = NIV_GOU && s.zones[NIV_GOU] ? s.zones[NIV_GOU].nom : null
    const d = NIV_DEL && s.zones[NIV_DEL] ? s.zones[NIV_DEL].nom : null
    if (!g && !d) continue
    const avant = { gouvernorat: s.gouvernorat_actuel ?? '', delegation: s.delegation_actuelle ?? '' }
    const apres = { gouvernorat: g ?? avant.gouvernorat, delegation: d ?? avant.delegation }
    const change = Object.keys(apres).filter(k => apres[k] !== avant[k])
    if (!change.length) continue
    await db.$transaction([
      db.station.update({ where: { id: s.id }, data: apres }),
      ...change.map(champ => db.stationHistory.create({
        data: { stationId: s.id, field: champ, oldValue: avant[champ], newValue: apres[champ], author: AUTEUR, source: 'Plateforme' },
      })),
    ])
    maj++
  }
  console.log(`\nTerminé : ${maj} stations rattachées. ${horsZone.length} restent hors découpage, à vérifier sur le terrain.`)
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => db.$disconnect())
