import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const report = JSON.parse(fs.readFileSync('local-recovery/independent-stations-applied.json', 'utf8'))
assert.equal(report.applied, true)
const before = new DatabaseSync(report.backup, { readOnly: true })
const after = new DatabaseSync('db/custom.db', { readOnly: true })
try {
  const ids = new Set(report.removedIds)
  const read = (db, name) => db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()
  const normalize = rows => rows.map(row => JSON.stringify(row)).sort()
  const checks = {}
  for (const table of ['Station', 'StationService', 'Review', 'StationHistory']) {
    const retained = read(before, table).filter(row => !ids.has(table === 'Station' ? row.id : row.stationId))
    assert.deepEqual(normalize(read(after, table)), normalize(retained), table + ' : données conservées modifiées')
    checks[table] = retained.length
  }
  for (const table of ['Brand', 'Service', 'User', 'TenantCatalogValue', 'TenantAccessProfile', 'TenantMemberAccess', 'TenantAccessConfig']) {
    assert.deepEqual(normalize(read(after, table)), normalize(read(before, table)), table + ' : données privées ou de configuration modifiées')
    checks[table] = 'unchanged'
  }
  const auditBefore = read(before, 'TenantDataAudit')
  const auditAfter = new Map(read(after, 'TenantDataAudit').map(row => [row.id, row]))
  for (const row of auditBefore) assert.deepEqual(auditAfter.get(row.id), row, 'Historique tenant altéré')
  checks.auditPreserved = auditBefore.length
  assert.equal(after.prepare('PRAGMA foreign_key_check').all().length, 0)
  assert.equal(after.prepare('SELECT COUNT(*) AS n FROM "Station" s LEFT JOIN "Brand" b ON b.id=s."brandId" WHERE s."brandId" IS NULL OR b."isIndependents"=1').get().n, 0)
  const result = { ok: true, retainedStations: report.retainedStations, counts: report.counts, checks }
  fs.writeFileSync('local-recovery/independent-stations-integrity.json', JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
} finally {
  before.close()
  after.close()
}
