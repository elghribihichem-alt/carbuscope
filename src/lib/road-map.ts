import type { ExpressionSpecification, LayerSpecification, LineLayerSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import type { StationRoadLink } from './station-roads'

export type RoadMapIndex = {
  version: 1
  archive: string
  sourceDate: string
  indexZoom: number
  geometryFile: string
  references: Record<string, { aliases: string[]; bounds: [number, number, number, number] }>
}
export type RoadMapPresentation = {
  enabled: boolean
  selected: string | null
  references: string[]
  index: RoadMapIndex | null
}
export const ROAD_COLORS = { motorway: '#087f8c', national: '#b4712e', selected: '#087cc0' }
export const ROAD_LAYER_IDS = ['bb-roads-casing', 'bb-roads-lines', 'bb-road-selected-casing', 'bb-road-selected', 'bb-road-selected-label']

/** Keep distinct numbering systems distinct, including compound OSM references. */
export function tileRoadReferences(value: unknown): string[] {
  if (typeof value !== 'string') return []
  return [...new Set(value.split(';').flatMap(part => {
    const match = part.trim().toUpperCase().match(/^(RN|GP|MC|RC|A|N|P|C)\s*([1-9][0-9]{0,2})(?:\s+[\u0600-\u06ff\s]+)?$/)
    return match ? [match[1] + match[2]] : []
  }))]
}

export function stationsOnRoad<T extends { roadLinks?: StationRoadLink[] }>(stations: T[], code: string | null): T[] {
  return code ? stations.filter(station => station.roadLinks?.some(link => link.code === code)) : stations
}

export function roadMapLayers(presentation?: RoadMapPresentation, dark = false): LayerSpecification[] {
  const aliases = presentation?.references.flatMap(code => presentation.index?.references[code]?.aliases ?? []) ?? []
  const motorwayAliases = presentation?.references.filter(code => /^A[0-9]+$/.test(code)).flatMap(code => presentation.index?.references[code]?.aliases ?? []) ?? []
  const selectedAliases = presentation?.selected ? presentation.index?.references[presentation.selected]?.aliases ?? [] : []
  const roadKind: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', ['highway', 'major_road']]]
  const filter: ExpressionSpecification = ['all', roadKind, ['in', ['get', 'ref'], ['literal', [...new Set(aliases)]]]]
  const selectedFilter: ExpressionSpecification = ['all', roadKind, ['in', ['get', 'ref'], ['literal', selectedAliases]]]
  const visibility = presentation?.enabled ? 'visible' : 'none'
  const selectedVisibility = presentation?.enabled && presentation.selected ? 'visible' : 'none'
  const width = (extra: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 5, 1.6 + extra, 10, 3 + extra, 16, 5 + extra]
  const color: ExpressionSpecification = ['case', ['in', ['get', 'ref'], ['literal', [...new Set(motorwayAliases)]]], ROAD_COLORS.motorway, ROAD_COLORS.national]
  const common = { source: 'road-network', minzoom: 5, maxzoom: 9 }
  const overview: (LineLayerSpecification | SymbolLayerSpecification)[] = [
    { ...common, id: ROAD_LAYER_IDS[0], type: 'line', filter, layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': dark ? '#172d35' : '#ffffff', 'line-width': width(2) } },
    { ...common, id: ROAD_LAYER_IDS[1], type: 'line', filter, layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width(0) } },
    { ...common, id: ROAD_LAYER_IDS[2], type: 'line', filter: selectedFilter, layout: { visibility: selectedVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': dark ? '#bfeeff' : '#ffffff', 'line-width': width(5) } },
    { ...common, id: ROAD_LAYER_IDS[3], type: 'line', filter: selectedFilter, layout: { visibility: selectedVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ROAD_COLORS.selected, 'line-width': width(1.5) } },
    { ...common, id: ROAD_LAYER_IDS[4], type: 'symbol', filter: selectedFilter,
      layout: { visibility: selectedVisibility, 'symbol-placement': 'line', 'symbol-spacing': 350,
        'text-field': presentation?.selected ?? '', 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-padding': 8 },
      paint: { 'text-color': dark ? '#d9f5ff' : '#07527b', 'text-halo-color': dark ? '#102e38' : '#ffffff', 'text-halo-width': 2 } },
  ]
  return [...overview, ...overview.map(layer => ({ ...layer, id: layer.id + '-detail', source: 'context', 'source-layer': 'roads', minzoom: 9, maxzoom: 24 }))]
}
