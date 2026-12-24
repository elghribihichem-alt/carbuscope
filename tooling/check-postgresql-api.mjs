import fs from 'node:fs'
import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'
import XLSX from 'xlsx'

const copy = JSON.parse(fs.readFileSync('local-recovery/postgresql-restore-current.json', 'utf8'))
assert.match(copy.database, /^black_baril_restore_/)
const db = new PrismaClient({ datasourceUrl: copy.appUrl })
const base = 'http://localhost:3002', checks = [], stamp = Date.now().toString()
async function req(url, actor, method = 'GET', body) {
  const response = await fetch(base + url, { method, headers: { ...(actor ? { cookie: actor.cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(180000) })
  const raw = Buffer.from(await response.arrayBuffer())
  let data; try { data = JSON.parse(raw.toString()) } catch { data = raw }
  return { status: response.status, body: data, headers: response.headers }
}
async function login(email) {
  const response = await req('/api/auth/login', null, 'POST', { email, password: 'carbuscope' })
  assert.equal(response.status, 200)
  return { cookie: response.headers.get('set-cookie').split(';')[0], user: response.body.user }
}
try {
  // This gate prevents accidentally running mutation tests against the real server.
  const runtimeProbe = await db.auditEvent.create({ data: { kind: 'QA_POSTGRESQL', actor: 'isolated-test', message: stamp } })
  const accounts = (await req('/api/auth/accounts')).body.comptes
  const a = await login(accounts.find(a => a.brandSlug === 'agil' && a.role === 'ADMIN' && !a.totpEnabled).email)
  const b = await login(accounts.find(a => a.brandSlug && a.brandSlug !== 'agil' && a.role === 'ADMIN' && !a.totpEnabled).email)
  const rootAccount = accounts.find(a => a.role === 'SUPER_ADMIN' && !a.totpEnabled)
  assert.ok(rootAccount, 'Compte plateforme de recette nécessaire.')
  const platform = await login(rootAccount.email)
  const supervision = await req('/api/super/supervision', platform)
  assert.equal(supervision.status, 200)
  assert.match(supervision.body.base.fichier, /PostgreSQL/)
  // A separate test-only identity, absent from the real database, verifies the target.
  const actor = await db.user.findUniqueOrThrow({ where: { id: a.user.id } })
  const profile = await db.tenantAccessProfile.create({ data: { tenantId: actor.tenantId, name: 'PG lecture Tunis ' + stamp, permissions: { stations: ['read', 'export'] }, stationScope: { type: 'GOVERNORATS', gouvernorats: ['Tunis'] } } })
  const reader = await db.user.create({ data: { name: 'Recette PostgreSQL', email: `qa.pg.${stamp}@example.invalid`, role: 'VIEWER', tenantId: actor.tenantId, brandSlug: actor.brandSlug, active: true, passwordHash: actor.passwordHash } })
  await db.tenantMemberAccess.create({ data: { tenantId: actor.tenantId, profileId: profile.id, userId: reader.id } })
  const c = await login(reader.email)
  assert.equal(await db.auditEvent.count({ where: { id: runtimeProbe.id } }), 1)
  const rows = await db.station.findMany({ where: { brandId: actor.tenantId, gouvernorat: 'Tunis' } })
  const overlays = await db.tenantCatalogValue.findMany({ where: { entityType: 'STATION' } })
  const station = rows.find(row => !overlays.some(entry => entry.entityId === row.id))
  assert.ok(station)
  const beforeA = (await req('/api/stations/' + station.id, a)).body.station
  const beforeB = (await req('/api/stations/' + station.id, b)).body.station
  const foreign = await db.station.findFirstOrThrow({ where: { gouvernorat: { not: 'Tunis' } } })
  assert.equal((await req('/api/stations/' + station.id, c, 'PATCH', { name: 'Interdit' })).status, 403)
  assert.equal((await req('/api/stations/export', c, 'POST', { ids: [foreign.id] })).status, 403)
  assert.ok((await req('/api/stations?limit=2200', c)).body.stations.every(row => row.gouvernorat === 'Tunis'))
  checks.push('Matrice HTTP : lecture territoriale, mutation et export hors périmètre refusés')

  const name = '=SUM(1,2) · PostgreSQL ' + stamp
  assert.equal((await req('/api/stations/' + station.id, a, 'PATCH', { name, address: 'Adresse privée ' + stamp })).status, 200)
  assert.equal((await req('/api/stations/' + station.id, a)).body.station.name, name)
  assert.equal((await req('/api/stations/' + station.id, b)).body.station.name, beforeB.name)
  assert.equal((await db.station.findUniqueOrThrow({ where: { id: station.id } })).name, station.name)
  await db.station.update({ where: { id: station.id }, data: { traffic: station.traffic + 7 } })
  const effective = (await req('/api/stations/' + station.id, a)).body.station
  assert.equal(effective.name, name); assert.equal(effective.traffic, station.traffic + 7)
  assert.equal((await req('/api/stations/' + station.id, b)).body.station.traffic, station.traffic + 7)
  assert.ok((await req('/api/stations/' + station.id, a)).body.history.some(event => event.field === 'name'))
  checks.push('Personnalisation privée, héritage du socle et historique après migration')

  const csv = await req('/api/stations/export', a, 'POST', { ids: [station.id] })
  assert.equal(csv.status, 200); assert.ok(csv.body.csv.includes("'=SUM"))
  const excel = await req('/api/stations/export', a, 'POST', { ids: [station.id], format: 'xlsx' })
  assert.equal(excel.status, 200); assert.equal(excel.body.subarray(0, 2).toString(), 'PK')
  const workbook = XLSX.read(excel.body), exported = XLSX.utils.sheet_to_json(workbook.Sheets.Stations)
  assert.equal(exported.length, 1); assert.ok(exported[0].Nom.startsWith("'=SUM")); assert.equal(typeof exported[0]['Trafic captif'], 'number')
  assert.equal(exported[0].Classe, beforeA.classification ? `${beforeA.classification.category} · ${beforeA.classification.nom}` : 'Non classée')
  assert.equal((await req('/api/stations/export', null, 'POST', { ids: [station.id] })).status, 401)
  checks.push('CSV/XLSX, nombres, classement et protection des formules')

  const created = await req('/api/stations', a, 'POST', { name: 'PG privée ' + stamp, gouvernorat: 'Tunis', delegation: 'Tunis', lat: 36.8, lng: 10.18, address: 'Recette isolée', brandSlug: 'agil', services: [] })
  assert.equal(created.status, 201); assert.equal((await req('/api/stations/' + created.body.station.id, b)).status, 404)
  assert.equal(await db.station.count(), 1860)
  const history = await req('/api/tenant/history?type=STATION', a)
  assert.equal(history.status, 200); assert.ok(history.body.events.every(event => event.tenantId === a.user.tenantId))
  const exportHistory = await req('/api/tenant/history/export?format=json', a)
  assert.equal(exportHistory.status, 200); assert.equal(exportHistory.body.tenantId, a.user.tenantId)
  checks.push('Station privée invisible au concurrent ; journal et export limités au tenant')

  const faces = async user => {
    const response = await req('/api/media/faces', user)
    assert.equal(response.status, 200)
    return response.body.panels.flatMap(panel => panel.faces).filter(face => face.access === 'FULL')
  }
  const af = await faces(a), bf = await faces(b)
  const face = af.find(face => bf.some(other => other.id === face.id))
  assert.ok(face, 'Face commune consultable par les deux enseignes nécessaire.')
  const bFace = bf.find(other => other.id === face.id)
  const rawFace = await db.mediaFace.findUniqueOrThrow({ where: { id: face.id } })
  const patched = await req('/api/media/faces/' + face.id, a, 'PATCH', { field: 'tmja', value: 54321 })
  assert.equal(patched.status, 200); assert.equal(patched.body.face.tmja, 54321)
  assert.equal((await faces(b)).find(other => other.id === face.id).tmja, bFace.tmja)
  assert.equal((await db.mediaFace.findUniqueOrThrow({ where: { id: face.id } })).tmja, rawFace.tmja)
  checks.push('Faces publicitaires : personnalisation isolée du socle et des concurrents')

  assert.equal((await req('/api/super/sauvegardes', a, 'POST', {})).status, 403)
  const backup = await req('/api/super/sauvegardes', platform, 'POST', {})
  assert.equal(backup.status, 201); assert.match(backup.body.sauvegarde.sha256, /^[a-f0-9]{64}$/)
  const backupList = await req('/api/super/sauvegardes', platform)
  assert.equal(backupList.status, 200); assert.ok(backupList.body.sauvegardes.some(item => item.id === backup.body.sauvegarde.id))
  assert.equal(backupList.body.automaticBackupsConfigured, false)
  assert.equal((await req('/api/super/sauvegardes', platform, 'PATCH', {})).status, 409)
  checks.push('Supervision PostgreSQL et sauvegarde réelle réservées à la plateforme')
  fs.writeFileSync('local-recovery/postgresql-api-qa.json', JSON.stringify({ ok: true, database: copy.database, checks }, null, 2))
  console.log(JSON.stringify({ ok: true, checks }))
} catch (error) {
  fs.writeFileSync('local-recovery/postgresql-api-qa.json', JSON.stringify({ ok: false, checks, error: error.message }, null, 2))
  throw error
} finally { await db.$disconnect() }
