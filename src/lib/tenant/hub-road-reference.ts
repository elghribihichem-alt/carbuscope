import { open, readFile } from 'node:fs/promises'
import path from 'node:path'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { PMTiles } from 'pmtiles'
import type { BasemapManifest } from '@/lib/vector-basemap'
import type { HubCoordinates, HubRoad } from '@/lib/hub-simulation'

type RoadLine = { road: Omit<HubRoad, 'distanceM'>; coords: number[][]; minLat: number; maxLat: number; minLng: number; maxLng: number }
export type RoadPosition = HubCoordinates & { road: HubRoad }
const classes = { primary: 'Voie principale', secondary: 'Voie secondaire structurante', tertiary: 'Voie tertiaire structurante' } as const
const metresLat = 111_195

export class HubRoadReferenceUnavailable extends Error {}

function tileX(lng: number, z: number) { return Math.floor((lng + 180) / 360 * 2 ** z) }
function tileY(lat: number, z: number) { return Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z) }

function nearestRoad(point: HubCoordinates, roads: RoadLine[], limitM: number): RoadPosition | null {
  const metresLng = metresLat * Math.cos(point.lat * Math.PI / 180)
  const dx = limitM / metresLng, dy = limitM / metresLat
  let nearest: RoadPosition | null = null
  for (const line of roads) {
    if (point.lat < line.minLat - dy || point.lat > line.maxLat + dy || point.lng < line.minLng - dx || point.lng > line.maxLng + dx) continue
    for (let i = 1; i < line.coords.length; i++) {
      const [a, b] = [line.coords[i - 1], line.coords[i]]
      const x = (a[0] - point.lng) * metresLng, y = (a[1] - point.lat) * metresLat
      const vx = (b[0] - a[0]) * metresLng, vy = (b[1] - a[1]) * metresLat
      const lengthSquared = vx * vx + vy * vy
      const fraction = lengthSquared ? Math.min(1, Math.max(0, -(x * vx + y * vy) / lengthSquared)) : 0
      const distanceM = Math.hypot(x + vx * fraction, y + vy * fraction)
      if (distanceM > limitM || nearest && distanceM >= nearest.road.distanceM) continue
      nearest = {
        lat: a[1] + (b[1] - a[1]) * fraction, lng: a[0] + (b[0] - a[0]) * fraction,
        road: { ...line.road, distanceM },
      }
    }
  }
  if (!nearest) return null
  return { ...nearest, lat: Number(nearest.lat.toFixed(7)), lng: Number(nearest.lng.toFixed(7)), road: { ...nearest.road, distanceM: Math.round(nearest.road.distanceM) } }
}

/** Uses the same local vector archive as the map. Location queries stay inside BLACK BARIL. */
export async function snapHubPositions(points: HubCoordinates[], limitM: number, manual: boolean): Promise<(RoadPosition | null)[]> {
  if (!points.length) return []
  try {
    const directory = path.join(process.cwd(), 'public', 'maps')
    const manifest = JSON.parse(await readFile(path.join(directory, 'basemap.json'), 'utf8')) as BasemapManifest
    const archive = manifest.archives.find(item => item.id === 'tunisia')
    if (!archive) throw new Error('Archive Tunisie absente')
    const file = await open(path.join(directory, archive.file), 'r')
    try {
      const tiles = new PMTiles({ getKey: () => archive.file, getBytes: async (offset, length) => {
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await file.read(buffer, 0, length, offset)
        return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + bytesRead) }
      } })
      const header = await tiles.getHeader()
      const z = Math.min(header.maxZoom, manual ? 15 : 13)
      const cache = new Map<string, Promise<RoadLine[]>>()
      async function readTile(x: number, y: number): Promise<RoadLine[]> {
        const response = await tiles.getZxy(z, x, y)
        if (!response) return []
        const layer = new VectorTile(new PbfReader(new Uint8Array(response.data))).layers.roads
        const lines: RoadLine[] = []
        for (let i = 0; layer && i < layer.length; i++) {
          const feature = layer.feature(i), properties = feature.properties
          const classification = properties.kind_detail as keyof typeof classes
          if (!Object.hasOwn(classes, classification)) continue
          const geometry = feature.toGeoJSON(x, y, z).geometry
          if (geometry.type !== 'LineString' && geometry.type !== 'MultiLineString') continue
          const named = properties['name:fr'] || properties['name:en'] || properties.name
          const ref = typeof properties.ref === 'string' ? properties.ref : ''
          const title = typeof named === 'string' ? named : ''
          const road = { name: [title, ref].filter(Boolean).join(' · ') || 'Axe sans nom', classification: classes[classification], sourceDate: archive!.dataDate.slice(0, 10) }
          for (const coords of geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates) {
            if (coords.length < 2) continue
            const lng = coords.map(point => point[0]), lat = coords.map(point => point[1])
            lines.push({ road, coords, minLng: Math.min(...lng), maxLng: Math.max(...lng), minLat: Math.min(...lat), maxLat: Math.max(...lat) })
          }
        }
        return lines
      }
      async function snap(point: HubCoordinates) {
        const dy = limitM / 110_000, dx = limitM / 85_000
        const surrounding: Promise<RoadLine[]>[] = []
        for (let x = tileX(point.lng - dx, z); x <= tileX(point.lng + dx, z); x++) {
          for (let y = tileY(point.lat + dy, z); y <= tileY(point.lat - dy, z); y++) {
            const key = `${x}/${y}`
            let tile = cache.get(key)
            if (!tile) { tile = readTile(x, y); cache.set(key, tile) }
            surrounding.push(tile)
          }
        }
        return nearestRoad(point, (await Promise.all(surrounding)).flat(), limitM)
      }
      const positions: (RoadPosition | null)[] = []
      for (let i = 0; i < points.length; i += 96) positions.push(...await Promise.all(points.slice(i, i + 96).map(snap)))
      return positions
    } finally { await file.close() }
  } catch (error) {
    console.error('Hub road reference', error)
    throw new HubRoadReferenceUnavailable('Le référentiel local des voies principales est indisponible.')
  }
}
