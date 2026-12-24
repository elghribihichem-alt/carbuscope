import { mkdir, readFile, writeFile, stat, rename, rm, copyFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const maps = path.join(root, 'public', 'maps')
const cli = path.join(root, 'local-tools', 'pmtiles', 'pmtiles.exe')
const sourceDate = '2026-11-16'
const source = 'https://build.protomaps.com/20261116.pmtiles'
const areas = [
  { id: 'grand-tunis', label: 'Grand Tunis', bbox: [9.8, 36.4, 10.65, 37.2] },
  { id: 'tunisia', label: 'Tunisie', bbox: [7.3, 30.1, 11.65, 37.7] },
]
await mkdir(maps, { recursive: true })

async function download(url, destination) {
  await mkdir(path.dirname(destination), { recursive: true })
  try { if ((await stat(destination)).size > 0) return } catch { /* First preparation. */ }
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw new Error(`Asset download failed (${response.status}) ${url}`)
  const part = destination + '.part'
  await writeFile(part, Buffer.from(await response.arrayBuffer()))
  await rename(part, destination)
}

const archives = []
for (const area of areas) {
  const filename = `${area.id}-20261116.pmtiles`
  const destination = path.join(maps, filename)
  let present = false
  try { present = (await stat(destination)).size > 0 } catch { /* First extraction. */ }
  if (!present) {
    console.log(`Extracting ${area.label} from ${sourceDate}, zooms 0–15`)
    const part = destination + '.part'
    // Both paths are fixed children of this project's public/maps directory.
    await rm(part, { force: true })
    execFileSync(cli, ['extract', source, part, '--bbox=' + area.bbox.join(','), '--maxzoom=15', '--download-threads=4', '--quiet'], { cwd: root, stdio: 'inherit', windowsHide: true })
    execFileSync(cli, ['verify', part], { cwd: root, stdio: 'inherit', windowsHide: true })
    await rename(part, destination)
  }
  const metadata = JSON.parse(execFileSync(cli, ['show', destination, '--metadata'], { cwd: root, encoding: 'utf8', windowsHide: true }))
  archives.push({ ...area, file: filename, bytes: (await stat(destination)).size, dataDate: metadata['planetiler:osm:osmosisreplicationtime'], schemaVersion: metadata.version })
  console.log(`${area.label} archive verified (${Math.round((await stat(destination)).size / 1048576)} MiB)`)
}

const assetRoot = 'https://protomaps.github.io/basemaps-assets'
const fonts = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic']
const ranges = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '1536-1791', '8192-8447', '11520-11775', '64256-64511', '65024-65279', '65280-65535']
for (const font of fonts) for (const range of ranges) {
  await download(`${assetRoot}/fonts/${encodeURIComponent(font)}/${range}.pbf`, path.join(maps, 'fonts', font, range + '.pbf'))
}
for (const flavor of ['light', 'dark']) for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) {
  await download(`${assetRoot}/sprites/v4/${flavor}${suffix}`, path.join(maps, 'sprites', flavor + suffix))
}
await copyFile(path.join(root, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs'), path.join(maps, 'maplibre-gl-worker.mjs'))
const maplibre = JSON.parse(await readFile(path.join(root, 'node_modules', 'maplibre-gl', 'package.json'), 'utf8'))
await writeFile(path.join(maps, 'basemap.json'), JSON.stringify({ source: 'Protomaps / OpenStreetMap / Natural Earth', sourceUrl: source, sourceDate, preparedAt: new Date().toISOString(), maxZoom: 15, maplibreVersion: maplibre.version, attribution: '© OpenStreetMap contributors · Protomaps', archives }, null, 2) + '\n')
execFileSync(process.execPath, [path.join(root, 'tooling', 'prepare-road-index.mjs')], { cwd: root, stdio: 'inherit', windowsHide: true })
console.log('National and Grand Tunis archives, glyphs, sprites and worker are ready.')
