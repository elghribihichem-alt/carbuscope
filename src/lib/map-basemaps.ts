/** Pure catalogue: safe to import from a toolbar without loading Leaflet. */
export type BasemapId = 'osm' | 'topo' | 'clair' | 'noir' | 'street' | 'blackbaril'
export type AdministrativeLevel = 'off' | 'district' | 'governorate' | 'delegation'
export type BoundaryStyle = { color: string; weight: number; dashed: boolean }
export const DEFAULT_DISTRICT_STYLE: BoundaryStyle = { color: '#7c3aed', weight: 2.5, dashed: false }

const root = 'https://server.arcgisonline.com/ArcGIS/rest/services/'
const esri = 'Tuiles &copy; Esri, HERE, Garmin, USGS, contributeurs OpenStreetMap'
export const BASEMAPS: Record<BasemapId, { label: string; url: string; reference?: string; maxNativeZoom: number; attribution: string }> = {
  blackbaril: { label: 'BLACK BARIL · Tunisie', url: '/maps/basemap.json', maxNativeZoom: 15, attribution: '&copy; OpenStreetMap · Protomaps' },
  osm: { label: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxNativeZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributeurs' },
  topo: { label: 'Esri · Topographique', url: root + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 19, attribution: esri },
  clair: { label: 'Esri · Canvas Light', url: root + 'Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', reference: root + 'Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 16, attribution: esri },
  noir: { label: 'Esri · Canvas Dark', url: root + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', reference: root + 'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 16, attribution: esri },
  street: { label: 'Esri · Plan routier', url: root + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 19, attribution: esri },
}
