import type { LouageRouteGeometry } from './louage-geometry'

export type PlaybackPoint = [number, number] // GeoJSON: longitude, latitude.
type Edge = { to: number; metres: number; gap: boolean }
export type PlaybackStep = { from: PlaybackPoint; to: PlaybackPoint; gap: boolean; metres: number; start: number; end: number; beforeMetres: number }
export type PlaybackPlan = { steps: PlaybackStep[]; duration: number; sourceMetres: number; gaps: number; gapMetres: number; startOffsetMetres: number; endOffsetMetres: number }
export type PlaybackSample = { position: PlaybackPoint | null; bearing: number; gap: boolean; sourceMetres: number; progress: number; finished: boolean }
const rad = (degrees: number) => degrees * Math.PI / 180
export function playbackDistance(a: PlaybackPoint, b: PlaybackPoint): number {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}
function bearing(a: PlaybackPoint, b: PlaybackPoint) {
  const dlng = rad(b[0] - a[0]), lat1 = rad(a[1]), lat2 = rad(b[1])
  return (Math.atan2(Math.sin(dlng) * Math.cos(lat2), Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dlng)) * 180 / Math.PI + 360) % 360
}

/** Keep steering continuous, including after several turns or timeline seeks. */
export function turnPlaybackBearing(current: number, next: number): number {
  return current + ((next - current + 180) % 360 + 360) % 360 - 180
}

/** An illustrative traversal of supplied geometry, never a navigable road itinerary.
 * Exact shared vertices form the graph. Disconnected components may be sequenced
 * only through explicit gaps, capped at 1.5 km. These gaps are never drawn or driven. */
export function buildPlaybackPlan(collection: LouageRouteGeometry, start: PlaybackPoint, finish: PlaybackPoint): PlaybackPlan {
  const points: PlaybackPoint[] = [], graph: Edge[][] = [], index = new Map<string, number>()
  const id = (value: number[]) => {
    const point: PlaybackPoint = [value[0], value[1]]
    if (!point.every(Number.isFinite) || point[0] < 7 || point[0] > 12 || point[1] < 30 || point[1] > 38) throw Error('Coordonnées du tracé invalides.')
    const key = point.join(',')
    if (!index.has(key)) { index.set(key, points.length); points.push(point); graph.push([]) }
    return index.get(key)!
  }
  const connect = (a: number, b: number, gap: boolean, metres = playbackDistance(points[a], points[b])) => {
    if (a === b || metres <= 0) return
    graph[a].push({ to: b, metres, gap }); graph[b].push({ to: a, metres, gap })
  }
  for (const feature of collection.features) {
    const parts = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    for (const part of parts) {
      let before: number | null = null
      for (const point of part) { const current = id(point); if (before !== null) connect(before, current, false); before = current }
    }
  }
  if (points.length < 2 || points.length > 10000) throw Error('Tracé trop court ou trop volumineux pour cette animation.')
  const component = Array<number>(points.length).fill(-1), groups: number[][] = []
  for (let i = 0; i < points.length; i++) {
    if (component[i] !== -1) continue
    const group: number[] = [], pending = [i], groupId = groups.length
    component[i] = groupId
    while (pending.length) { const node = pending.pop()!; group.push(node); for (const edge of graph[node]) if (component[edge.to] === -1) { component[edge.to] = groupId; pending.push(edge.to) } }
    groups.push(group)
  }
  // Only the closest pair between separate components can form a labelled transition.
  for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
    let best = Infinity, first = -1, second = -1
    for (const i of groups[a]) for (const j of groups[b]) { const distance = playbackDistance(points[i], points[j]); if (distance < best) { best = distance; first = i; second = j } }
    if (best <= 1500) connect(first, second, true, best)
  }
  const nearest = (point: PlaybackPoint) => points.reduce((best, candidate, i) => playbackDistance(candidate, point) < playbackDistance(points[best], point) ? i : best, 0)
  const origin = nearest(start), destination = nearest(finish)
  if (origin === destination) throw Error('Les deux extrémités de lecture sont confondues.')
  const distances = Array<number>(points.length).fill(Infinity), previous: (null | { node: number; edge: Edge })[] = Array(points.length).fill(null), visited = new Set<number>()
  distances[origin] = 0
  for (let count = 0; count < points.length; count++) {
    let node = -1
    for (let i = 0; i < points.length; i++) if (!visited.has(i) && Number.isFinite(distances[i]) && (node === -1 || distances[i] < distances[node])) node = i
    if (node === -1 || node === destination) break
    visited.add(node)
    for (const edge of graph[node]) {
      // Strongly penalize missing geometry, so a gap cannot cheaply shortcut a supplied road.
      const cost = distances[node] + (edge.gap ? edge.metres * 100 + 100 : edge.metres)
      if (cost < distances[edge.to]) { distances[edge.to] = cost; previous[edge.to] = { node, edge } }
    }
  }
  if (!Number.isFinite(distances[destination])) throw Error('Les portions reçues sont trop éloignées pour une lecture entre les deux gares.')
  const path: { from: PlaybackPoint; to: PlaybackPoint; gap: boolean; metres: number }[] = []
  for (let node = destination; node !== origin;) { const link = previous[node]; if (!link) throw Error('Lecture du tracé impossible.'); path.unshift({ from: points[link.node], to: points[node], gap: link.edge.gap, metres: link.edge.metres }); node = link.node }
  const sourceMetres = path.reduce((sum, step) => sum + (step.gap ? 0 : step.metres), 0)
  if (sourceMetres <= 0) throw Error('Aucune portion routière exploitable dans la lecture.')
  let seconds = 0, beforeMetres = 0
  const steps = path.map(step => {
    const duration = step.gap ? .65 : 75 * step.metres / sourceMetres
    const value = { ...step, start: seconds, end: seconds + duration, beforeMetres }
    seconds += duration; if (!step.gap) beforeMetres += step.metres
    return value
  })
  return { steps, duration: seconds, sourceMetres, gaps: path.filter(step => step.gap).length, gapMetres: path.reduce((sum, step) => sum + (step.gap ? step.metres : 0), 0), startOffsetMetres: playbackDistance(start, points[origin]), endOffsetMetres: playbackDistance(finish, points[destination]) }
}

export function reversePlaybackPlan(plan: PlaybackPlan): PlaybackPlan {
  let seconds = 0, beforeMetres = 0
  const steps = [...plan.steps].reverse().map(step => {
    const duration = step.end - step.start
    const value = { ...step, from: step.to, to: step.from, start: seconds, end: seconds + duration, beforeMetres }
    seconds += duration; if (!step.gap) beforeMetres += step.metres
    return value
  })
  return { ...plan, steps, startOffsetMetres: plan.endOffsetMetres, endOffsetMetres: plan.startOffsetMetres }
}

export function samplePlayback(plan: PlaybackPlan, elapsed: number): PlaybackSample {
  const time = Number.isFinite(elapsed) ? Math.max(0, Math.min(plan.duration, elapsed)) : 0
  // Binary search prevents scanning the geometry on every animation frame.
  let lo = 0, hi = plan.steps.length - 1
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (plan.steps[mid].end <= time) lo = mid + 1; else hi = mid }
  const step = plan.steps[lo], fraction = Math.max(0, Math.min(1, (time - step.start) / (step.end - step.start)))
  return { position: step.gap ? null : [step.from[0] + (step.to[0] - step.from[0]) * fraction, step.from[1] + (step.to[1] - step.from[1]) * fraction], bearing: bearing(step.from, step.to), gap: step.gap, sourceMetres: step.beforeMetres + (step.gap ? 0 : step.metres * fraction), progress: plan.duration ? time / plan.duration : 0, finished: time >= plan.duration }
}
