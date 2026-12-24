// Preserve the delivered file byte for byte; build a geometry-only diagnostic beside it.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import ts from 'typescript'

const input = process.argv[2]
const receivedOn = process.argv[3]
const realPathDeclaredOn = process.argv[4] ?? null
if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(receivedOn ?? '')) throw Error('Usage: node tooling/prepare-louage-pilot.mjs <source.geojson> <réception YYYY-MM-DD> [déclaration du parcours réel YYYY-MM-DD]')
if (realPathDeclaredOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(realPathDeclaredOn)) throw Error('Date de déclaration du parcours invalide.')
const source = await fs.readFile(input)
if (source.byteLength > 10 * 1024 * 1024) throw Error('Fichier trop volumineux pour le pilote.')
const compiled = ts.transpileModule(await fs.readFile('src/lib/louage-geometry.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const unit = { exports: {} }
new Function('exports', compiled)(unit.exports)
const { inspection } = unit.exports.inspectLouageGeometry(JSON.parse(source.toString('utf8')))
const manifest = {
  id: 'LG-KAI-SOU-TEST', name: 'Kairouan ↔ Sousse', file: '/maps/louages/kairsou.geojson',
  sourceFile: path.basename(input), source: 'Fichier de test fourni par l’utilisateur', receivedOn,
  sha256: createHash('sha256').update(source).digest('hex'), bytes: source.byteLength,
  originStationId: 'GL-KAIROUAN', destinationStationId: 'GL-SOUSSE',
  direction: 'UNDETERMINED', readyForOperations: false, realPathDeclaredOn, inspection,
}
await fs.mkdir('public/maps/louages', { recursive: true })
await fs.mkdir('src/data/louages', { recursive: true })
await fs.writeFile('public/maps/louages/kairsou.geojson', source)
await fs.writeFile('src/data/louages/kairouan-sousse.json', JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ imported: manifest.sourceFile, ...inspection }))
