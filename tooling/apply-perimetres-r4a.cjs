// Référentiel territorial, lot R4a : périmètres de la matrice et districts des enseignes passent en CODES.
//   node tooling/apply-perimetres-r4a.cjs              AFFICHE ce qui serait écrit, n'écrit rien
//   node tooling/apply-perimetres-r4a.cjs --appliquer  écrit dans une transaction, avec une ligne de journal par enseigne
// Profils (TenantAccessProfile.stationScope) de type GOVERNORATS : ajoute `codes` (TN-52…) ; `gouvernorats` devient la
// liste des noms par défaut du référentiel. Districts (TenantCatalogValue DISTRICT_CONFIG) : chaque district reçoit `codes`.
// S'arrête si un nom n'est pas reconnu : rien n'est écrit tant qu'un périmètre ou un district ne se rattache pas entier.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
const appliquer = process.argv.includes('--appliquer')
const cle = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')

;(async () => {
  const gouv = await db.$queryRaw`SELECT code, nom FROM "TerritoireNom" WHERE niveau = 'GOUVERNORAT'`
  const nomDefaut = new Map(gouv.map(g => [g.code, g.nom]))
  const vars = await db.$queryRaw`SELECT v.code, v.cle FROM "TerritoireVariante" v JOIN "TerritoireNom" n ON n.code = v.code WHERE n.niveau = 'GOUVERNORAT'`
  const parCle = new Map(); for (const g of gouv) parCle.set(cle(g.nom), g.code); for (const v of vars) parCle.set(v.cle, v.code)
  const code = x => nomDefaut.has(x) ? x : parCle.get(cle(x)) ?? null
  const inconnus = [], ecritures = []
  console.log(`Référentiel : ${gouv.length} gouvernorats. ${appliquer ? 'APPLICATION.' : 'Essai : rien n’est écrit.'}\n`)

  const profils = await db.tenantAccessProfile.findMany({ select: { id: true, tenantId: true, name: true, stationScope: true } })
  let pg = 0
  for (const p of profils) {
    const sc = p.stationScope ?? {}
    if (sc.type !== 'GOVERNORATS') continue
    pg++
    const codes = [...new Set((Array.isArray(sc.codes) && sc.codes.length ? sc.codes : (sc.gouvernorats ?? []).map(n => { const c = code(n); if (!c) inconnus.push(`profil « ${p.name} » : ${n}`); return c })).filter(Boolean))].sort()
    const apres = { type: 'GOVERNORATS', codes, gouvernorats: codes.map(c => nomDefaut.get(c)) }
    console.log(`  profil « ${p.name} » : ${(sc.gouvernorats ?? []).join(', ')} → ${codes.join(', ')}`)
    ecritures.push({ type: 'profil', id: p.id, tenantId: p.tenantId, avant: sc, apres })
  }
  console.log(`Profils : ${profils.length} · périmètre par gouvernorats : ${pg}`)

  const districts = await db.tenantCatalogValue.findMany({ where: { entityType: 'DISTRICT_CONFIG' }, select: { tenantId: true, entityId: true, values: true } })
  for (const d of districts) {
    const liste = Array.isArray(d.values?.districts) ? d.values.districts : []
    const apres = liste.map(x => {
      const codes = [...new Set((Array.isArray(x.codes) && x.codes.length ? x.codes : (x.gouvernorats ?? []).map(n => { const c = code(n); if (!c) inconnus.push(`district « ${x.name} » : ${n}`); return c })).filter(Boolean))]
      return { id: x.id, name: x.name, codes, gouvernorats: codes.map(c => nomDefaut.get(c)) }
    })
    const total = apres.flatMap(x => x.codes)
    if (total.length !== 24 || new Set(total).size !== 24) inconnus.push(`districts de l’enseigne ${d.tenantId} : ${new Set(total).size} gouvernorats distincts sur 24`)
    console.log(`  districts de l’enseigne ${d.tenantId} : ${apres.map(x => `${x.name} (${x.codes.length})`).join(' · ')}`)
    ecritures.push({ type: 'districts', tenantId: d.tenantId, entityId: d.entityId, avant: d.values, apres: { ...d.values, districts: apres } })
  }
  console.log(`Découpages personnalisés : ${districts.length} (les autres enseignes utilisent le découpage officiel, déjà en codes dans le code)`)

  if (inconnus.length) { console.log('\nNON RECONNUS, rien n’est écrit :\n  ' + inconnus.join('\n  ')); process.exitCode = 1; return }
  if (!appliquer) { console.log('\nAucune écriture. Relancez avec --appliquer.'); return }
  await db.$transaction(async tx => {
    for (const e of ecritures) {
      if (e.type === 'profil') await tx.tenantAccessProfile.update({ where: { id: e.id }, data: { stationScope: e.apres, version: { increment: 1 } } })
      else await tx.tenantCatalogValue.update({ where: { tenantId_entityType_entityId: { tenantId: e.tenantId, entityType: 'DISTRICT_CONFIG', entityId: e.entityId } }, data: { values: e.apres, version: { increment: 1 } } })
      await tx.tenantDataAudit.create({ data: { tenantId: e.tenantId, actorId: 'referentiel-r4a', actorName: 'Référentiel territorial (R4a)', entityType: e.type === 'profil' ? 'MATRIX_PROFILE' : 'DISTRICT_CONFIG', entityId: e.id ?? e.entityId, action: 'CODES_TERRITOIRE', before: e.avant, after: e.apres } })
    }
  })
  console.log(`\nÉcrit : ${ecritures.length} ligne(s), chacune journalisée.`)
})().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
