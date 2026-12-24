// Aligne les profils de Matrice enregistrés sur les modèles actuels (PROFILE_TEMPLATES).
// Règle : on AJOUTE les droits manquants du modèle, on ne retire jamais un droit
// qu'une enseigne a donné elle-même. Seuls les profils portant le nom d'un modèle sont concernés.
//   node tooling/maj-profils-matrice.mjs              affiche les écarts, n'écrit rien
//   node tooling/maj-profils-matrice.mjs --appliquer  écrit (version du profil +1)
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { PrismaClient } from '@prisma/client'

const env = { ...process.env }
for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
// matrix-policy.ts n'importe rien : on le transpile à la volée pour lire les modèles sans les recopier.
const source = fs.readFileSync('src/lib/tenant/matrix-policy.ts', 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const temp = path.join(os.tmpdir(), `matrix-policy-${Date.now()}.mjs`)
fs.writeFileSync(temp, js)
const { PROFILE_TEMPLATES } = await import(pathToFileURL(temp).href)
fs.rmSync(temp, { force: true })

const appliquer = process.argv.includes('--appliquer')
const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL })
try {
  const modeles = new Map(PROFILE_TEMPLATES.map(t => [t.name, t]))
  const profils = await db.tenantAccessProfile.findMany({ include: { tenant: { select: { name: true } } }, orderBy: [{ tenantId: 'asc' }, { name: 'asc' }] })
  let aMettreAJour = 0
  for (const p of profils) {
    const modele = modeles.get(p.name)
    if (!modele) continue
    const actuel = p.permissions && typeof p.permissions === 'object' ? p.permissions : {}
    const fusion = { ...actuel }, ajouts = []
    for (const [module, actions] of Object.entries(modele.permissions)) {
      const avant = new Set(Array.isArray(actuel[module]) ? actuel[module] : [])
      const manquantes = actions.filter(a => !avant.has(a))
      if (manquantes.length) { fusion[module] = [...avant, ...manquantes]; ajouts.push(`${module} +${manquantes.join(',')}`) }
    }
    if (!ajouts.length) continue
    aMettreAJour++
    console.log(`${(p.tenant?.name ?? p.tenantId).padEnd(14)} ${p.name.padEnd(28)} ${ajouts.join(' · ')}`)
    if (appliquer) await db.tenantAccessProfile.update({ where: { id: p.id }, data: { permissions: fusion, version: { increment: 1 } } })
  }
  console.log(aMettreAJour ? `${aMettreAJour} profil(s) ${appliquer ? 'mis à jour' : 'à mettre à jour — relancez avec --appliquer'}.` : 'Tous les profils sont déjà alignés sur les modèles.')
} finally { await db.$disconnect() }
