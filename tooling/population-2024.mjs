/**
 * Population 2024 et code ISO dans GovernoratStat, depuis le référentiel
 * administratif ACTIF (AdministrativeArea, propriétés de chaque gouvernorat).
 *
 * Le Radar calculait le parc et les ratios sur la population 2014. Le
 * référentiel importé le 13 novembre porte déjà population_2024 : rien à
 * télécharger, on recopie une table dans l'autre.
 *
 *   node tooling/population-2024.mjs              affiche les écarts, n'écrit rien
 *   node tooling/population-2024.mjs --appliquer  écrit
 *
 * Écrit aussi isoCode (TN-11…) : c'est la clé qui permettra demain de joindre
 * par code plutôt que par nom.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
// L'environnement AVANT Prisma (piège déjà payé : le .env suivi porte des CHANGE_ME).
for (const nom of ['.env.local', '.env']) {
  let t; try { t = readFileSync(path.join(racine, nom), 'utf8') } catch { continue }
  for (const l of t.split('\n')) {
    const m = l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

// Même règle que src/lib/territoire.ts (dupliquée ici faute de pouvoir importer
// du TypeScript depuis un script Node ; à garder identique).
const cle = n => (n ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
  .replace(/^la manouba$/, 'manouba').replace(/^kef$/, 'le kef') || '__unknown__'

const appliquer = process.argv.includes('--appliquer')
const { PrismaClient } = await import('@prisma/client')
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL })

try {
  const [jeu] = await db.$queryRaw`SELECT id FROM "AdministrativeDataset" WHERE active ORDER BY "importedAt" DESC LIMIT 1`
  if (!jeu) throw new Error('Aucun référentiel administratif actif.')
  const zones = await db.$queryRaw`
    SELECT code, name, (properties->>'population_2024')::int AS pop2024,
           (properties->>'Superficie (km²)')::float AS surface,
           (SELECT count(*)::int FROM "AdministrativeArea" d
             WHERE d."datasetId" = a."datasetId" AND d.level = 'delegation' AND d."parentCode" = a.code) AS delegations
    FROM "AdministrativeArea" a WHERE "datasetId" = ${jeu.id} AND level = 'governorate'`
  const parCle = new Map(zones.map(z => [cle(z.name), z]))
  const stats = await db.governoratStat.findMany({ orderBy: { name: 'asc' } })

  let ecrits = 0
  const orphelins = []
  console.log('Gouvernorat        code    pop. actuelle → 2024        écart')
  for (const g of stats) {
    const z = parCle.get(cle(g.name))
    if (!z) { orphelins.push(g.name); continue }
    if (!Number.isFinite(z.pop2024)) { orphelins.push(`${g.name} (pas de population_2024)`); continue }
    const ecart = z.pop2024 - g.population
    console.log(`${g.name.padEnd(18)} ${z.code.padEnd(7)} ${String(g.population).padStart(9)} → ${String(z.pop2024).padEnd(9)} ${ecart >= 0 ? '+' : ''}${ecart}`)
    if (appliquer) {
      await db.governoratStat.update({
        where: { id: g.id },
        data: {
          population: z.pop2024, isoCode: z.code,
          ...(z.surface ? { areaKm2: z.surface } : {}),
          ...(z.delegations ? { delegationCount: z.delegations } : {}),
          updatedAt: new Date(), updatedBy: 'referentiel-administratif-2024',
        },
      })
      ecrits++
    }
  }
  if (orphelins.length) console.log('\nSans correspondance :', orphelins.join(', '))
  console.log(appliquer ? `\n${ecrits} gouvernorat(s) mis à jour.` : '\nRien n\'a été écrit. Relancez avec --appliquer.')
} finally {
  await db.$disconnect()
}
