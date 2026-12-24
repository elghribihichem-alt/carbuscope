import { layers, namedFlavor } from '@protomaps/basemaps'
import type { StyleSpecification } from 'maplibre-gl'
import { roadMapLayers } from './road-map'

export type MapLanguage = 'fr' | 'en'
export type VectorMapTheme = 'auto' | 'light' | 'dark'
export type BasemapManifest = {
  sourceDate: string
  maxZoom: number
  archives: { id: string; file: string; bytes: number; dataDate: string; bbox: number[] }[]
}

/** Context layers contain public geography. Tenant entities are rendered by the application. */
export function vectorBasemapStyle(origin: string, archive: string, language: MapLanguage, theme: 'light' | 'dark'): StyleSpecification {
  const root = new URL('/maps/', origin).href
  const flavor = { ...namedFlavor(theme), water: theme === 'dark' ? '#0b2230' : '#dcebee' }
  const contextLayers = layers('context', flavor, { lang: language })
    .filter(layer => !('source-layer' in layer) || layer['source-layer'] !== 'pois')
    .map(layer => {
      if (layer.type !== 'symbol' || !layer.layout?.['text-field']) return layer
      const field = JSON.stringify(layer.layout['text-field'])
      if (!field.includes('"name"') && !field.includes('"name:')) return layer
      return { ...layer, layout: { ...layer.layout,
        'text-field': ['coalesce', ['get', `name:${language}`], ['get', 'name:en'], ['get', 'pgf:name'], ['get', 'name']],
      } } as typeof layer
    })
  return {
    version: 8,
    glyphs: root + 'fonts/{fontstack}/{range}.pbf',
    sprite: root + 'sprites/' + theme,
    sources: {
      'road-network': { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0 },
      context: { type: 'vector', url: 'pmtiles://' + root + archive,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Protomaps' },
    },
    layers: [...contextLayers.filter(layer => layer.type !== 'symbol'), ...roadMapLayers(undefined, theme === 'dark'), ...contextLayers.filter(layer => layer.type === 'symbol')],
  }
}
