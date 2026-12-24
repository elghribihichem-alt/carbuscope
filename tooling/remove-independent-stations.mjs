import { PrismaClient } from '@prisma/client'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

// Explicit maintenance, never called by app startup or seed. Dry run by default.
const root = process.cwd()
const source = path.resolve(root, 'db/custom.db')
const db = new PrismaClient({ datasourceUrl: 'file:' + source.replaceAll('\\', '/') })
const apply = process.argv.includes('--apply')
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
try {
  const brands = await db.brand.findMany({ orderBy: { slug: 'asc' } })
  const targets = brands.filter(brand => brand.isIndependents)
  const rows = await db.station.findMany({ orderBy: { id: 'asc' } })
  const removed = rows.filter(row => targets.some(brand => brand.id === row.brandId))
  const ids = removed.map(row => row.id)
  const retained = rows.filter(row => !ids.includes(row.id))
  if (retained.some(row => !row.brandId)) throw new Error('Station sans enseigne à examiner avant suppression.')
  const counts = Object.fromEntries(brands.filter(brand => !brand.isIndependents).map(brand => [brand.slug, retained.filter(row => row.brandId === brand.id).length]))
  const linked = {
    services: await db.stationService.count({ where: { stationId: { in: ids } } }),
    reviews: await db.review.count({ where: { stationId: { in: ids } } }),
    history: await db.stationHistory.count({ where: { stationId: { in: ids } } }),
    privateOverlays: await db.tenantCatalogValue.count({ where: { entityType: 'STATION', entityId: { in: ids } } }),
  }
  // Private material and immutable audits require a separate disposition; never silently delete them.
  if (linked.privateOverlays) throw new Error('Des personnalisations privées concernent les stations ciblées : traitement explicite requis.')
  const baseline = hash(retained)
  let backup = null
  if (apply && ids.length) {
    fs.mkdirSync(path.join(root, 'local-recovery'), { recursive: true })
    backup = path.resolve(root, 'local-recovery', `before-independent-removal-${Date.now()}.db`).replaceAll('\\', '/')
    await db.$executeRawUnsafe("VACUUM INTO '" + backup.replaceAll("'", "''") + "'")
    await db.$transaction(async tx => {
      const result = await tx.station.deleteMany({ where: { id: { in: ids }, brand: { isIndependents: true } } })
      if (result.count !== ids.length) throw new Error('Le périmètre a changé ; transaction annulée.')
      if (hash(await tx.station.findMany({ orderBy: { id: 'asc' } })) !== baseline) throw new Error('Une station conservée a changé ; transaction annulée.')
      await tx.auditEvent.create({ data: {
        kind: 'SYSTEME', actor: 'black-baril-maintenance',
        message: `Suppression autorisée des ${ids.length} stations de démonstration indépendantes et de leurs liens (${linked.services} services, ${linked.reviews} avis, ${linked.history} historiques de fiche). Sauvegarde préalable : ${path.basename(backup)}. Stations sous enseigne conservées : ${JSON.stringify(counts)}.`,
      } })
    }, { timeout: 120000 })
    const violations = await db.$queryRawUnsafe('PRAGMA foreign_key_check')
    if (violations.length) throw new Error('Contrôle des relations en échec après suppression ; consulter la sauvegarde.')
  }
  const report = { applied: apply, removedStations: ids.length, retainedStations: retained.length, counts, linked, backup, retainedHash: baseline, removedIds: ids }
  fs.mkdirSync(path.join(root, 'local-recovery'), { recursive: true })
  fs.writeFileSync(path.join(root, 'local-recovery', `independent-stations-${apply ? 'applied' : 'plan'}.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ ...report, removedIds: undefined }, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await db.$disconnect()
}
