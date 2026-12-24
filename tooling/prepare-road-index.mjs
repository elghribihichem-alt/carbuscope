import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { PMTiles } from 'pmtiles'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const ts = require('typescript')
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename)
const { tileRoadReferences } = require('../src/lib/road-map.ts')
const maps = path.join(root, 'public', 'maps')
const manifest = JSON.parse(await fs.readFile(path.join(maps, 'basemap.json'), 'utf8'))
const archive = manifest.archives.find(item => item.id === 'tunisia')
if (!archive) throw Error('Prepare the national PMTiles archive first.')
const file = await fs.open(path.join(maps, archive.file), 'r')
const z = 10
const index = { version: 1, archive: archive.file, sourceDate: archive.dataDate, indexZoom: z, geometryFile: 'road-lines.geojson', references: {} }
const overview = { type: 'FeatureCollection', features: [] }
try {
  const tiles = new PMTiles({ getKey: () => archive.file, getBytes: async (offset, length) => {
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await file.read(buffer, 0, length, offset)
    return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + bytesRead) }
  } })
  const tileX = lon => Math.floor((lon + 180) / 360 * 2 ** z)
  const tileY = lat => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z)
  const [west, south, east, north] = archive.bbox
  let count = 0
  for (let x = tileX(west); x <= tileX(east); x++) for (let y = tileY(north); y <= tileY(south); y++) {
    const response = await tiles.getZxy(z, x, y)
    if (!response) continue
    const roads = new VectorTile(new PbfReader(new Uint8Array(response.data))).layers.roads
    if (!roads) continue
    for (let i = 0; i < roads.length; i++) {
      const feature = roads.feature(i)
      if (!['highway', 'major_road'].includes(feature.properties.kind)) continue
      const codes = tileRoadReferences(feature.properties.ref)
      if (!codes.length) continue
      const geometry = feature.toGeoJSON(x, y, z).geometry
      if (!['LineString', 'MultiLineString'].includes(geometry.type)) continue
      const coordinates = geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates.flat()
      const inside = coordinates.filter(([lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north)
      if (!inside.length) continue
      overview.features.push({ type: 'Feature', properties: { ref: feature.properties.ref, kind: feature.properties.kind }, geometry })
      for (const code of codes) {
        const entry = index.references[code] ??= { aliases: [], bounds: [180, 90, -180, -90] }
        if (!entry.aliases.includes(feature.properties.ref)) entry.aliases.push(feature.properties.ref)
        for (const [lon, lat] of inside) {
          entry.bounds[0] = Math.min(entry.bounds[0], lon)
          entry.bounds[1] = Math.min(entry.bounds[1], lat)
          entry.bounds[2] = Math.max(entry.bounds[2], lon)
          entry.bounds[3] = Math.max(entry.bounds[3], lat)
        }
      }
    }
    count++
  }
  for (const entry of Object.values(index.references)) entry.aliases.sort()
  const destination = path.join(maps, 'road-index.json')
  await fs.writeFile(path.join(maps, index.geometryFile) + '.part', JSON.stringify(overview))
  await fs.rename(path.join(maps, index.geometryFile) + '.part', path.join(maps, index.geometryFile))
  await fs.writeFile(destination + '.part', JSON.stringify(index))
  await fs.rename(destination + '.part', destination)
  console.log(JSON.stringify({ tiles: count, references: Object.keys(index.references).sort(), bytes: (await fs.stat(destination)).size,
    overviewFeatures: overview.features.length, overviewBytes: (await fs.stat(path.join(maps, index.geometryFile))).size }))
} finally { await file.close() }
