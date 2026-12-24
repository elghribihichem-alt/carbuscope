import fs from 'node:fs'
import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'
import { resolveMatrixAccess, stationInScope } from '../src/lib/tenant/matrix'
import { mutateMatrix, MatrixConflict } from '../src/lib/tenant/matrix-admin'
import { allows } from '../src/lib/tenant/matrix-policy'
import { createTenantClient } from '../src/lib/tenant/prisma-scope'
import type { SessionUser } from '../src/lib/types'

const copy = JSON.parse(fs.readFileSync('local-recovery/postgresql-restore-current.json', 'utf8'))
assert.match(copy.database, /^black_baril_restore_/)
const db = new PrismaClient({ datasourceUrl: copy.appUrl })
const actor = (user: any): SessionUser => ({ ...user, brandName: null, spaces: [], matrix: null })
try {
  const brand = await db.brand.findUniqueOrThrow({ where: { slug: 'agil' } })
  const owner = await db.tenantMemberAccess.findFirstOrThrow({ where: { tenantId: brand.id, isOwner: true }, include: { user: true } })
  const admin = actor(owner.user)
  const other = await db.user.findFirstOrThrow({ where: { tenantId: brand.id, id: { not: admin.id }, role: { not: 'SUPER_ADMIN' } } })
  const foreign = await db.tenantAccessProfile.findFirstOrThrow({ where: { tenantId: { not: brand.id } } })
  await mutateMatrix(db, admin, { operation: 'profile', name: 'Recette PostgreSQL Tunis', description: 'Copie isolée uniquement', permissions: { stations: ['read'] }, stationScope: { type: 'GOVERNORATS', gouvernorats: ['Tunis'] } })
  let profile = await db.tenantAccessProfile.findUniqueOrThrow({ where: { tenantId_name: { tenantId: brand.id, name: 'Recette PostgreSQL Tunis' } } })
  const member = await db.tenantMemberAccess.findUniqueOrThrow({ where: { userId: other.id } })
  await mutateMatrix(db, admin, { operation: 'member', userId: other.id, profileId: profile.id, enabled: true, version: member.version })
  let access = await resolveMatrixAccess(db, actor(other))
  assert.ok(allows(access, 'stations')); assert.equal(allows(access, 'stations', 'update'), false)
  assert.ok(stationInScope(access, { gouvernorat: 'Tunis' }, brand.id)); assert.equal(stationInScope(access, { gouvernorat: 'Sfax' }, brand.id), false)
  await assert.rejects(() => mutateMatrix(db, admin, { operation: 'member', userId: other.id, profileId: foreign.id, enabled: true, version: member.version + 1 }))
  await assert.rejects(() => mutateMatrix(db, admin, { operation: 'member', userId: admin.id, profileId: profile.id, enabled: false, version: owner.version }))
  await assert.rejects(() => mutateMatrix(db, actor(other), { operation: 'modules', disabledModules: ['stations'], version: 1 }))
  const mutation = { operation: 'profile', id: profile.id, version: profile.version, name: profile.name, description: 'Version suivante', permissions: { stations: ['read'] }, stationScope: { type: 'ALL', gouvernorats: [] } }
  await mutateMatrix(db, admin, mutation)
  await assert.rejects(() => mutateMatrix(db, admin, mutation), MatrixConflict)
  profile = await db.tenantAccessProfile.findUniqueOrThrow({ where: { id: profile.id } })
  const config = await db.tenantAccessConfig.findUniqueOrThrow({ where: { tenantId: brand.id } })
  await mutateMatrix(db, admin, { operation: 'modules', disabledModules: ['stations'], version: config.version })
  assert.equal(allows(await resolveMatrixAccess(db, actor(other)), 'stations'), false)
  assert.ok(allows(await resolveMatrixAccess(db, admin), 'matrix', 'manage'))
  await mutateMatrix(db, admin, { operation: 'modules', disabledModules: [], version: config.version + 1 })
  const latest = await db.tenantMemberAccess.findUniqueOrThrow({ where: { userId: other.id } })
  await mutateMatrix(db, admin, { operation: 'member', userId: other.id, profileId: profile.id, enabled: false, version: latest.version })
  assert.equal(allows(await resolveMatrixAccess(db, actor(other)), 'stations'), false)
  const scoped = createTenantClient(db, async () => ({ tenantId: brand.id, userId: admin.id, role: 'ADMIN', brandSlug: brand.slug }))
  const foreignReport = await db.report.findFirstOrThrow({ where: { tenantId: { not: brand.id } } })
  assert.equal(await scoped.report.findFirst({ where: { id: foreignReport.id } }), null)
  await assert.rejects(() => scoped.report.update({ where: { id: foreignReport.id }, data: { name: 'Interdit' } }))
  assert.equal(await db.station.count(), 1860)
  const checks = ['Droits et périmètre Tunis', 'Profil étranger et garant protégés', 'Conflit de version', 'Coupure et révocation immédiates', 'Isolation lecture/écriture des rapports', 'Socle de 1 860 stations préservé']
  fs.writeFileSync('local-recovery/postgresql-matrix-qa.json', JSON.stringify({ ok: true, checks }, null, 2))
  console.log(JSON.stringify({ ok: true, checks }))
} finally { await db.$disconnect() }
