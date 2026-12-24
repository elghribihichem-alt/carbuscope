import type { FeatureCollection, LineString, MultiLineString } from 'geojson'

export type LouageRouteGeometry = FeatureCollection<LineString | MultiLineString>
export type RouteGeometryInspection = {
  features: number; parts: number; vertices: number; components: number; branchVertices: number
  geometryKm: number; bounds: [number, number, number, number]; references: string[]
}
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const radians = (value: number) => value * Math.PI / 180
function distance(a: number[], b: number[]) {
  const dlat = radians(b[1] - a[1]), dlng = radians(b[0] - a[0])
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(radians(a[1])) * Math.cos(radians(b[1])) * Math.sin(dlng / 2) ** 2
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}

/** Exact shared-coordinate connectivity diagnostic, never an inferred route or a road-access test. */
export function inspectLouageGeometry(value: unknown): { collection: LouageRouteGeometry; inspection: RouteGeometryInspection } {
  if (!record(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features) || !value.features.length) throw Error('Collection GeoJSON vide ou invalide.')
  if (value.features.length > 10000) throw Error('Ce pilote accepte au maximum 10 000 tronçons.')
  if (value.crs !== undefined) {
    const crs = value.crs
    if (!record(crs) || !record(crs.properties) || typeof crs.properties.name !== 'string' || !/CRS84$|EPSG(?::|::|\/0\/)4326$/i.test(crs.properties.name)) throw Error('Coordonnées WGS84 / CRS84 requises.')
  }
  const nodes = new Map<string, { parent: string; neighbours: Set<string> }>()
  const find = (key: string): string => {
    let root = key
    while (nodes.get(root)!.parent !== root) root = nodes.get(root)!.parent
    while (key !== root) { const next = nodes.get(key)!.parent; nodes.get(key)!.parent = root; key = next }
    return root
  }
  const add = (position: number[]) => {
    const key = position.slice(0, 2).join(',')
    if (!nodes.has(key)) nodes.set(key, { parent: key, neighbours: new Set() })
    return key
  }
  let parts = 0, vertices = 0, geometryKm = 0
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  const references = new Set<string>()
  for (const feature of value.features) {
    if (!record(feature) || feature.type !== 'Feature' || !record(feature.geometry)) throw Error('Entité GeoJSON invalide.')
    const geometry = feature.geometry
    if (geometry.type !== 'LineString' && geometry.type !== 'MultiLineString') throw Error('Seuls les tronçons LineString et MultiLineString sont acceptés.')
    if (!Array.isArray(geometry.coordinates)) throw Error('Coordonnées de tronçon absentes.')
    const strings = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
    if (!strings.length) throw Error('Tronçon vide.')
    if (record(feature.properties) && typeof feature.properties.ref === 'string') references.add(feature.properties.ref)
    for (const points of strings) {
      if (!Array.isArray(points) || points.length < 2) throw Error('Un tronçon doit contenir au moins deux positions.')
      parts++
      let previous: number[] | null = null
      for (const position of points) {
        if (!Array.isArray(position) || position.length < 2 || !position.every(item => typeof item === 'number' && Number.isFinite(item))) throw Error('Position géographique invalide.')
        const [lng, lat] = position
        if (lng < 7 || lng > 12 || lat < 30 || lat > 38) throw Error('Position hors du périmètre tunisien du pilote ; vérifier le système de coordonnées.')
        vertices++
        if (vertices > 500000) throw Error('Géométrie trop volumineuse pour ce pilote.')
        bounds[0] = Math.min(bounds[0], lng); bounds[1] = Math.min(bounds[1], lat)
        bounds[2] = Math.max(bounds[2], lng); bounds[3] = Math.max(bounds[3], lat)
        const key = add(position)
        if (previous) {
          const before = add(previous)
          if (before !== key) { nodes.get(key)!.neighbours.add(before); nodes.get(before)!.neighbours.add(key) }
          nodes.get(find(before))!.parent = find(key)
          geometryKm += distance(previous, position)
        }
        previous = position
      }
    }
  }
  return { collection: value as unknown as LouageRouteGeometry, inspection: {
    features: value.features.length, parts, vertices, geometryKm, bounds,
    components: new Set([...nodes.keys()].map(find)).size,
    branchVertices: [...nodes.values()].filter(node => node.neighbours.size > 2).length,
    references: [...references].sort(),
  } }
}
